import hashlib
import importlib.resources
import json
from urllib.parse import quote

from fastapi import APIRouter, Depends, Request, Response
from fastapi.responses import JSONResponse

from app.deps import Deps, get_deps
from app.errors import ApiError
from app.event_rules import parse_time, public_record
from app.events import drop_pending, validate_event
from app.http import read_json
from app.ids import hash_token, new_id, new_token, utc_iso
from app.publish import publish_feed
from app.signin import COOKIE, SESSION, make_session, session_email
from app.stalls import event_venues, venue_names
from app.store import get_event, get_submission, insert_submission, new_event_id, save_event, set_status
from shared.schema import validate_shapes

router = APIRouter()


def _same_origin_json(request, deps):
    if request.headers.get('origin') != deps.settings.admin_origin:
        raise ApiError(403, 'not allowed')
    if not request.headers.get('content-type', '').startswith('application/json'):
        raise ApiError(415, 'send JSON')


async def require_admin(request: Request, deps: Deps = Depends(get_deps)):
    token = request.cookies.get(COOKIE)
    email = session_email(deps.settings.session_key, token, deps.now()) if token else None
    if not email or email not in deps.settings.admin_emails:
        raise ApiError(403, 'not allowed')
    if request.method not in ('GET', 'HEAD'):
        _same_origin_json(request, deps)
    return email


@router.get('/admin/api/signin')
async def signin_config(deps: Deps = Depends(get_deps)):
    return {'clientId': deps.settings.google_client_id}


@router.post('/admin/api/session')
async def sign_in(request: Request, deps: Deps = Depends(get_deps)):
    _same_origin_json(request, deps)
    credential = (await read_json(request, 10_000)).get('credential')
    email = await deps.google(credential) if isinstance(credential, str) and credential else None
    if not email or email not in deps.settings.admin_emails:
        raise ApiError(403, 'this account is not a reviewer')
    response = JSONResponse({'email': email})
    response.set_cookie(COOKIE, make_session(deps.settings.session_key, email, deps.now()),
                        max_age=int(SESSION.total_seconds()), path='/', secure=True, httponly=True, samesite='strict')
    return response


@router.post('/admin/api/signout')
async def sign_out(request: Request, deps: Deps = Depends(get_deps)):
    _same_origin_json(request, deps)
    response = JSONResponse({'ok': True})
    response.delete_cookie(COOKIE, path='/', secure=True, httponly=True, samesite='strict')
    return response


@router.get('/admin/api/me')
@router.post('/admin/api/me')
async def me(email: str = Depends(require_admin)):
    return {'email': email}



def _same_place(a, b):
    rooms = (a.get('room') or '').lower(), (b.get('room') or '').lower()
    return a['anchor'] == b['anchor'] and (rooms[0] == rooms[1] or not rooms[0] or not rooms[1])


def _duplicate_key(record):
    return record['title'].lower(), record['anchor'], (record.get('room') or '').lower(), record['startsAt']


def _overlaps(a, b):
    return parse_time(a['startsAt']) < parse_time(b['endsAt']) and parse_time(b['startsAt']) < parse_time(a['endsAt'])


async def _warnings(deps, sub):
    record, warnings = sub['payload'], []
    for row in await deps.db.all("SELECT data FROM events WHERE status = 'scheduled' AND ends_at >= ? AND id != ?",
                                 (utc_iso(deps.now()), sub['event_id'])):
        other = json.loads(row['data'])
        if _same_place(record, other) and _overlaps(record, other):
            warnings.append(f'overlaps "{other["title"]}" in the same place')
    for row in await deps.db.all("SELECT id, payload FROM submissions WHERE kind = 'event' AND status = 'pending' "
                                 'AND id != ? AND event_id != ?', (sub['id'], sub['event_id'])):
        other = json.loads(row['payload'])
        if _duplicate_key(other) == _duplicate_key(record):
            warnings.append(f'looks like a duplicate of pending submission {row["id"]}')
        elif _same_place(record, other) and _overlaps(record, other):
            warnings.append(f'overlaps pending "{other["title"]}" in the same place')
    return warnings


async def _pending(deps, sub_id):
    sub = await get_submission(deps.db, sub_id)
    if sub is None or sub['kind'] != 'event':
        raise ApiError(404, 'no such submission')
    if sub['status'] != 'pending':
        raise ApiError(409, f'this submission is already {sub["status"]}')
    return sub


@router.get('/admin/api/submissions')
async def list_submissions(status: str = 'pending', kind: str = 'event', deps: Deps = Depends(get_deps),
                           _: str = Depends(require_admin)):
    rows = await deps.db.all('SELECT * FROM submissions WHERE status = ? AND kind = ? ORDER BY created_at DESC, id DESC',
                             (status, kind))
    items, names = [], await venue_names(deps)
    for row in rows:
        record = json.loads(row['payload'])
        items.append({'id': row['id'], 'kind': row['kind'], 'status': row['status'], 'createdAt': row['created_at'],
                      'title': record.get('title'), 'organizer': record.get('organizer'),
                      'venue': names.get(record.get('anchor'), record.get('anchor')),
                      'startsAt': record.get('startsAt'), 'endsAt': record.get('endsAt'),
                      'hasPoster': bool(row['poster_key']),
                      'isEdit': await get_event(deps.db, row['event_id']) is not None})
    return {'items': items}


# An edit without a poster of its own keeps the live one when approved, so the reviewer sees that one.
def _kept_poster(sub, live):
    if sub['poster_key'] or sub['payload'].get('noPoster') or not live:
        return None
    return live['poster_key']


async def _detail(deps, sub):
    live = await get_event(deps.db, sub['event_id'])
    kept = _kept_poster(sub, live) if sub['status'] == 'pending' else None
    venue = (await venue_names(deps)).get(sub['payload'].get('anchor'), sub['payload'].get('anchor'))
    return {'id': sub['id'], 'kind': sub['kind'], 'status': sub['status'], 'createdAt': sub['created_at'],
            'email': sub['submitter_email'], 'event': sub['payload'], 'venue': venue,
            'mapUrl': f'{deps.settings.map_origin}/?to={quote(venue)}', 'hasPoster': bool(sub['poster_key'] or kept),
            'posterIsLive': bool(kept),
            'isEdit': live is not None, 'live': live['data'] if live else None,
            'warnings': await _warnings(deps, sub) if sub['status'] == 'pending' else []}


@router.get('/admin/api/submissions/{sub_id}')
async def show_submission(sub_id: str, deps: Deps = Depends(get_deps), _: str = Depends(require_admin)):
    sub = await get_submission(deps.db, sub_id)
    if sub is None or sub['kind'] != 'event':
        raise ApiError(404, 'no such submission')
    return await _detail(deps, sub)


# Reviewers can change anything before approving. "poster" absent keeps it, a new image replaces it,
# null removes it (and, for an edit of a live event, the live poster too once approved).
@router.patch('/admin/api/submissions/{sub_id}')
async def edit_submission(sub_id: str, request: Request, deps: Deps = Depends(get_deps),
                          _: str = Depends(require_admin)):
    body = await read_json(request)
    sub = await _pending(deps, sub_id)
    record, poster, errors = await validate_event(body, deps, deps.now())
    if errors:
        raise ApiError(422, *errors)
    poster_key = sub['poster_key']
    if 'poster' in body:
        if poster_key:
            await deps.private.delete(poster_key)
        poster_key = None
        if poster:
            data, mime, ext = poster
            poster_key = f'pending/{sub_id}-{hashlib.sha256(data).hexdigest()[:8]}.{ext}'
            await deps.private.put(poster_key, data, mime)
        else:
            record['noPoster'] = True
    elif sub['payload'].get('noPoster'):
        record['noPoster'] = True
    await deps.db.execute('UPDATE submissions SET payload = ?, poster_key = ? WHERE id = ?',
                          (json.dumps(record, ensure_ascii=False), poster_key, sub_id))
    return await _detail(deps, await get_submission(deps.db, sub_id))


# A reviewer loads events they already hold (a fest's own list), one per call so each carries its poster.
# Each goes through the same checks as a club's submission and waits as pending; nothing is published here.
@router.post('/admin/api/import-event', status_code=201)
async def import_event(request: Request, deps: Deps = Depends(get_deps), admin: str = Depends(require_admin)):
    body = await read_json(request)
    now = deps.now()
    record, poster, errors = await validate_event(body, deps, now)
    if errors:
        raise ApiError(422, *errors)
    submission_id, event_id = new_id(now), await new_event_id(deps.db)
    poster_key = None
    if poster:
        data, mime, ext = poster
        poster_key = f'pending/{submission_id}-{hashlib.sha256(data).hexdigest()[:8]}.{ext}'
        await deps.private.put(poster_key, data, mime)
    await insert_submission(deps.db, id=submission_id, kind='event', payload=record, ip_hash='import', now=now,
                            email=admin, event_id=event_id, token_hash=hash_token(new_token()), poster_key=poster_key)
    return {'id': submission_id}


@router.get('/admin/api/venues')
async def venues(deps: Deps = Depends(get_deps), _: str = Depends(require_admin)):
    venues, _ = await event_venues(deps, deps.now())
    return {'venues': [{'anchor': a, 'name': n} for a, n in sorted(venues.items(), key=lambda kv: kv[1])]}


@router.get('/admin/api/events')
async def published_events(deps: Deps = Depends(get_deps), _: str = Depends(require_admin)):
    rows = await deps.db.all("SELECT data FROM events WHERE status IN ('scheduled', 'cancelled') AND ends_at >= ? "
                             'ORDER BY starts_at, id', (utc_iso(deps.now()),))
    items, names = [], await venue_names(deps)
    for row in rows:
        e = json.loads(row['data'])
        items.append({'id': e['id'], 'title': e['title'], 'venue': names.get(e['anchor'], e['anchor']),
                      'startsAt': e['startsAt'], 'endsAt': e['endsAt'], 'status': e['status'],
                      'link': f"{deps.settings.map_origin}/event/{e['id']}",
                      **({'showFrom': e['showFrom']} if e.get('showFrom') else {})})
    return {'items': items}


@router.post('/admin/api/events/{event_id}/takedown')
async def take_down(event_id: str, deps: Deps = Depends(get_deps), _: str = Depends(require_admin)):
    live = await get_event(deps.db, event_id)
    if live is None:
        raise ApiError(404, 'no such event')
    if live['status'] == 'removed':
        raise ApiError(409, 'this event is already taken down')
    now = deps.now()
    if live['poster_key']:
        await deps.public.delete(live['poster_key'])
    await drop_pending(deps, event_id, 'withdrawn', now)
    await save_event(deps.db, {**live['data'], 'status': 'removed'}, None, now)
    await publish_feed(deps)
    return {'status': 'removed'}


# A reviewer changes a published event through a pending copy of it, so the change is checked and approved like
# a club's own edit. The copy keeps the club's edit link, and its live poster unless the reviewer replaces it.
@router.post('/admin/api/events/{event_id}/edit', status_code=201)
async def edit_published(event_id: str, deps: Deps = Depends(get_deps), admin: str = Depends(require_admin)):
    live = await get_event(deps.db, event_id)
    if live is None:
        raise ApiError(404, 'no such event')
    if live['status'] in ('cancelled', 'removed'):
        raise ApiError(409, f'this event is {live["status"]}')
    waiting = await deps.db.one("SELECT id FROM submissions WHERE event_id = ? AND status = 'pending' "
                                'ORDER BY created_at DESC, id DESC LIMIT 1', (event_id,))
    if waiting:
        return {'id': waiting['id']}
    last = await deps.db.one('SELECT submitter_email, edit_token_hash FROM submissions WHERE event_id = ? '
                             'ORDER BY created_at DESC, id DESC LIMIT 1', (event_id,))
    now = deps.now()
    submission_id = new_id(now)
    record = {k: v for k, v in live['data'].items() if k not in ('id', 'status', 'poster')}
    await insert_submission(deps.db, id=submission_id, kind='event', payload=record, ip_hash='admin', now=now,
                            email=last['submitter_email'] if last else admin, event_id=event_id,
                            token_hash=last['edit_token_hash'] if last else hash_token(new_token()))
    return {'id': submission_id}


@router.get('/admin/api/submissions/{sub_id}/poster')
async def show_poster(sub_id: str, deps: Deps = Depends(get_deps), _: str = Depends(require_admin)):
    sub = await get_submission(deps.db, sub_id)
    got = await deps.private.get(sub['poster_key']) if sub and sub['poster_key'] else None
    if sub and got is None and sub['kind'] == 'event':
        kept = _kept_poster(sub, await get_event(deps.db, sub['event_id']))
        got = await deps.public.get(kept) if kept else None
    if got is None:
        raise ApiError(404, 'no poster')
    return Response(got[0], media_type=got[1], headers={'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'no-store'})


@router.post('/admin/api/submissions/{sub_id}/approve')
async def approve(sub_id: str, deps: Deps = Depends(get_deps), _: str = Depends(require_admin)):
    sub = await _pending(deps, sub_id)
    now, live = deps.now(), await get_event(deps.db, sub['event_id'])
    if live and live['status'] == 'cancelled':
        raise ApiError(409, 'the organiser cancelled this event')
    if live and live['status'] == 'removed':
        raise ApiError(409, 'this event was taken down')
    poster_key = live['poster_key'] if live else None
    poster_url = live['data'].get('poster') if live else None
    if sub['payload'].get('noPoster') and poster_key:
        await deps.public.delete(poster_key)
        poster_key = poster_url = None
    if sub['poster_key']:
        got = await deps.private.get(sub['poster_key'])
        if got:
            data, mime = got
            ext = sub['poster_key'].rsplit('.', 1)[1]
            new_key = f'posters/{sub["event_id"]}-{hashlib.sha256(data).hexdigest()[:8]}.{ext}'
            await deps.public.put(new_key, data, mime, 'public, max-age=31536000, immutable')
            if poster_key and poster_key != new_key:
                await deps.public.delete(poster_key)
            poster_key, poster_url = new_key, f'{deps.settings.public_base}/{new_key}'
    record = public_record(sub['event_id'], sub['payload'], 'scheduled', poster_url)
    problems = validate_shapes({'events.json': [record]}, {})
    if problems:
        raise ApiError(422, *problems)
    await save_event(deps.db, record, poster_key, now)
    if sub['poster_key']:
        await deps.private.delete(sub['poster_key'])
    await deps.db.execute('UPDATE submissions SET poster_key = NULL WHERE id = ?', (sub_id,))
    await set_status(deps.db, sub_id, 'approved', now)
    await publish_feed(deps)
    return {'status': 'approved', 'event': record}


@router.post('/admin/api/submissions/{sub_id}/reject')
async def reject(sub_id: str, request: Request, deps: Deps = Depends(get_deps), _: str = Depends(require_admin)):
    body = await read_json(request, 10_000)
    note = body.get('note')
    if note is not None and (not isinstance(note, str) or len(note) > 300):
        raise ApiError(422, 'note must be text of at most 300 characters')
    sub = await _pending(deps, sub_id)
    if sub['poster_key']:
        await deps.private.delete(sub['poster_key'])
    await deps.db.execute('UPDATE submissions SET poster_key = NULL WHERE id = ?', (sub_id,))
    await set_status(deps.db, sub_id, 'rejected', deps.now(), note.strip() if note else None)
    return {'status': 'rejected'}


# The Google lines are only for the sign-in button; the map origin is the survey preview's frame.
def page_csp(map_origin):
    return ("default-src 'none'; script-src 'self' https://accounts.google.com/gsi/client; "
            "style-src 'self' https://accounts.google.com/gsi/style; "
            f"frame-src https://accounts.google.com/gsi/ {map_origin}; "
            "connect-src 'self' https://accounts.google.com/gsi/; img-src 'self' blob:; "
            "frame-ancestors 'none'; base-uri 'none'; form-action 'none'")


PAGE_FILES = {'': ('index.html', 'text/html; charset=utf-8'),
              'admin.js': ('admin.js', 'text/javascript; charset=utf-8'),
              'admin.css': ('admin.css', 'text/css; charset=utf-8'),
              'cabins.js': ('cabins.js', 'text/javascript; charset=utf-8'),
              'survey-words.js': ('survey-words.js', 'text/javascript; charset=utf-8'),
              'floor-plan.css': ('floor-plan.css', 'text/css; charset=utf-8')}


@router.get('/admin/{name:path}')
async def admin_page(name: str, deps: Deps = Depends(get_deps)):
    if name not in PAGE_FILES:
        raise ApiError(404, 'not found')
    filename, mime = PAGE_FILES[name]
    body = importlib.resources.files('app.admin_static').joinpath(filename).read_bytes()
    return Response(body, media_type=mime, headers={'Content-Security-Policy': page_csp(deps.settings.map_origin),
                                                    'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff'})
