from fastapi import APIRouter, Depends, Request

from app.deps import Deps, get_deps
from app.errors import ApiError
from app.event_rules import check_email, check_event
from app.http import client_ip, read_json
from app.ids import day_of, hash_token, ip_hash, new_id, new_token
from app.limits import allow
from app.posters import PosterError, decode_poster
from app.publish import publish_feed
from app.stalls import event_venues
from app.store import get_event, insert_submission, latest_for_token, new_event_id, save_event, set_status

router = APIRouter()


async def validate_event(body, deps, now):
    venues, known = await event_venues(deps, now)
    record, errors = check_event(body, venues, now, stalls_known=known)
    poster = None
    if body.get('poster') is not None:
        try:
            poster = decode_poster(body['poster'])
        except PosterError as e:
            errors.append(str(e))
    return record, poster, errors


@router.post('/v1/events', status_code=201)
async def submit_event(request: Request, deps: Deps = Depends(get_deps)):
    body = await read_json(request)
    now, ip = deps.now(), client_ip(request)
    who = ip_hash(deps.settings.ip_salt_key, ip, day_of(now))
    if not await deps.turnstile(str(body.get('turnstile') or ''), ip):
        raise ApiError(403, 'the spam check failed, please try again')
    # Campus wifi puts every club behind a few shared addresses, so the daily cap per network is generous;
    # the spam check above still stops scripts.
    if not await allow(deps.db, 'event', who, day_of(now), 60):
        raise ApiError(429, 'too many submissions from this network today, try again tomorrow')
    record, poster, errors = await validate_event(body, deps, now)
    email, email_error = check_email(body.get('email'))
    if email_error:
        errors.insert(0, email_error)
    if errors:
        raise ApiError(422, *errors)

    submission_id, event_id, token = new_id(now), await new_event_id(deps.db), new_token()
    poster_key = None
    if poster:
        data, mime, ext = poster
        poster_key = f'pending/{submission_id}.{ext}'
        await deps.private.put(poster_key, data, mime)
    await insert_submission(deps.db, id=submission_id, kind='event', payload=record, ip_hash=who, now=now,
                            email=email, event_id=event_id, token_hash=hash_token(token), poster_key=poster_key)
    return {'id': submission_id, 'token': token}


def _token(request: Request):
    header = request.headers.get('authorization', '')
    return header[7:].strip() if header.lower().startswith('bearer ') else ''


async def _owned(request, deps):
    token = _token(request)
    latest = await latest_for_token(deps.db, hash_token(token)) if token else None
    if latest is None:
        raise ApiError(404, 'this edit link is not valid')
    return token, latest


async def drop_pending(deps, event_id, status, now):
    for row in await deps.db.all("SELECT id, poster_key FROM submissions WHERE event_id = ? AND status = 'pending'",
                                 (event_id,)):
        if row['poster_key']:
            await deps.private.delete(row['poster_key'])
        await set_status(deps.db, row['id'], status, now)


@router.get('/v1/events/manage')
async def show_event(request: Request, deps: Deps = Depends(get_deps)):
    _, latest = await _owned(request, deps)
    live = await get_event(deps.db, latest['event_id'])
    return {'status': latest['status'], 'event': latest['payload'], 'live': live['data'] if live else None}


@router.patch('/v1/events/manage', status_code=201)
async def edit_event(request: Request, deps: Deps = Depends(get_deps)):
    token, latest = await _owned(request, deps)
    body = await read_json(request)
    now = deps.now()
    who = ip_hash(deps.settings.ip_salt_key, client_ip(request), day_of(now))
    live = await get_event(deps.db, latest['event_id'])
    if latest['status'] == 'withdrawn' or (live and live['status'] in ('cancelled', 'removed')):
        raise ApiError(409, 'this event was cancelled and can no longer be edited')
    if not await allow(deps.db, 'edit', who, day_of(now), 80):
        raise ApiError(429, 'too many edits from this network today, try again tomorrow')
    record, poster, errors = await validate_event(body, deps, now)
    if errors:
        raise ApiError(422, *errors)
    # No poster in the edit means "keep the one waiting for review", not "drop it".
    kept = None
    if 'poster' not in body and latest['status'] == 'pending' and latest['poster_key']:
        got = await deps.private.get(latest['poster_key'])
        kept = (*got, latest['poster_key'].rsplit('.', 1)[1]) if got else None
    await drop_pending(deps, latest['event_id'], 'superseded', now)
    submission_id = new_id(now)
    poster_key = None
    if poster or kept:
        data, mime, ext = poster or kept
        poster_key = f'pending/{submission_id}.{ext}'
        await deps.private.put(poster_key, data, mime)
    await insert_submission(deps.db, id=submission_id, kind='event', payload=record, ip_hash=who, now=now,
                            email=latest['submitter_email'], event_id=latest['event_id'],
                            token_hash=hash_token(token), poster_key=poster_key)
    return {'id': submission_id}


@router.delete('/v1/events/manage')
async def cancel_event(request: Request, deps: Deps = Depends(get_deps)):
    _, latest = await _owned(request, deps)
    now = deps.now()
    await drop_pending(deps, latest['event_id'], 'withdrawn', now)
    live = await get_event(deps.db, latest['event_id'])
    if live is None:
        return {'status': 'withdrawn'}
    if live['status'] == 'removed':
        return {'status': 'removed'}
    if live['status'] != 'cancelled':
        await save_event(deps.db, {**live['data'], 'status': 'cancelled'}, live['poster_key'], now)
        await publish_feed(deps)
    return {'status': 'cancelled'}
