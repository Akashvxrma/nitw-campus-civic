"""Reviewing online surveys. Approving applies the change lists to main and commits them in one go."""
import copy
import json
import re
from urllib.parse import quote, urlparse

import httpx
from fastapi import APIRouter, Depends, Request
from fastapi.responses import JSONResponse

from app.admin import require_admin
from app.changes import apply, dump, identity, label, merge, point, props, records
from app.deps import Deps, get_deps
from app.errors import ApiError
from app.http import read_json
from app.ids import utc_iso
from app.store import get_submission, set_status
from app.survey import MAX_BODY, MAX_CHANGES, check_change
from shared.categories import CATEGORIES
from shared.validate import validate_data

router = APIRouter()

WANTED = re.compile(r'data/(curated|raw)/[^/]+\.json|data/categories\.json')
BOT = {'name': 'nitw-map bot', 'email': 'nitw-map-bot@users.noreply.github.com'}
TRIES = 3


class Invalid(Exception):
    def __init__(self, general, by_submission):
        self.general, self.by_submission = general, by_submission


def _parse(files):
    raw, curated, categories, broken = {}, {}, {}, []
    for path, text in sorted(files.items()):
        try:
            value = json.loads(text)
        except ValueError:
            broken.append(f'{path} on main is not valid JSON')
            continue
        if path == 'data/categories.json':
            categories = value
        else:
            (raw if path.startswith('data/raw/') else curated)[path.rsplit('/', 1)[1]] = value
    if broken:
        raise Invalid(broken, {})
    return raw, curated, categories


def _names(raw):
    return {f['properties']['@id']: f['properties']['name'] for blob in raw.values() for f in blob.get('features', [])
            if f.get('properties', {}).get('@id') and f['properties'].get('name')}


def _changes(sub):
    return sub['payload']['changes']


def _apply_all(raw, curated, categories, subs, today):
    after = copy.deepcopy(curated)
    ops = [apply(after, _changes(sub)) for sub in subs]
    problems = validate_data(raw, after, categories, today)
    if not problems:
        return after, ops
    # Find whose change broke what: each survey alone on top of main, minus what main already had.
    baseline = set(validate_data(raw, curated, categories, today))
    by_submission = {}
    for sub in subs:
        alone = copy.deepcopy(curated)
        apply(alone, _changes(sub))
        own = [p for p in validate_data(raw, alone, categories, today) if p not in baseline]
        if own:
            by_submission[sub['id']] = own
    blamed = {p for own in by_submission.values() for p in own}
    general = [f'already on main: {p}' if p in baseline else p for p in problems if p not in blamed]
    raise Invalid(general, by_submission)


def _one_line(text):
    return ' '.join(str(text).split())[:80]


def _message(subs, ops, names):
    done = [(op, change['file'], _one_line(label(change['file'], change['record'], names)))
            for sub, sub_ops in zip(subs, ops) for change, op in zip(_changes(sub), sub_ops)]
    if len(done) == 1:
        return f'survey: {done[0][0]} {done[0][2]}'
    surveys = f'{len(subs)} survey{"" if len(subs) == 1 else "s"}'
    return f'survey: {len(done)} changes from {surveys}\n\n' + '\n'.join(f'- {op} {file}: {name}' for op, file, name in done)


async def publish(deps, subs):
    """Commit the surveys to main. Returns (commit sha, message)."""
    github, branch = deps.github, deps.settings.github_branch
    today = deps.now().date().isoformat()
    for _ in range(TRIES):
        head = await github.head(branch)
        files = await github.read(head, WANTED.fullmatch)
        raw, curated, categories = _parse(files)
        after, ops = _apply_all(raw, curated, categories, subs, today)
        changed = {f'data/curated/{name}': dump(blob, files.get(f'data/curated/{name}'))
                   for name, blob in after.items() if blob != curated.get(name)}
        message = _message(subs, ops, _names(raw))
        if not changed:
            return head, message
        commit = await github.write(head, changed, message, BOT)
        if await github.move(branch, commit):
            return commit, message
    raise ApiError(409, 'main kept changing while approving, try again')


def _ids(body):
    ids = body.get('ids')
    if not isinstance(ids, list) or not 0 < len(ids) <= 50 or not all(isinstance(i, str) for i in ids):
        raise ApiError(422, 'choose at least one survey')
    return list(dict.fromkeys(ids))


async def _pending(deps, ids):
    subs = []
    for sub_id in ids:
        sub = await get_submission(deps.db, sub_id)
        if sub is None or sub['kind'] != 'survey':
            raise ApiError(404, 'no such survey')
        if sub['status'] != 'pending':
            raise ApiError(409, f'this survey is already {sub["status"]}')
        subs.append(sub)
    return sorted(subs, key=lambda s: (s['created_at'], s['id']))


async def _main_curated(deps):
    """The curated files on main, to tell edits from adds. None when GitHub can't be asked."""
    if deps.github is None:
        return None
    try:
        head = await deps.github.head(deps.settings.github_branch)
        files = await deps.github.read(head, lambda path: re.fullmatch(r'data/curated/[^/]+\.json', path))
        return {path.rsplit('/', 1)[1]: json.loads(text) for path, text in files.items()}
    except (httpx.HTTPError, ValueError, KeyError):
        return None


def _summary(deps, change, op, op_from, before):
    file, record = change['file'], change['record']
    p = props(file, record) or {}
    anchor = p.get('anchor')
    spot = point(file, record)
    origin = deps.settings.map_origin
    map_url = (f'{origin}/?to={quote(f"{spot[0]},{spot[1]}")}' if spot
               else f'{origin}/?to={quote(deps.venues[anchor])}' if anchor in deps.venues else None)
    return {'file': file, 'op': op, 'opFrom': op_from, 'label': label(file, record, deps.venues),
            'building': deps.venues.get(anchor, anchor), 'category': p.get('category'), 'kind': p.get('kind'),
            'floor': p.get('floor'), 'mapUrl': map_url, 'record': record, 'before': before,
            'after': merge(file, before, record) if before is not None else record}


def _against(main, changes):
    """Each change's op, and the record main holds for it just before it applies (None for an add)."""
    if main is None:
        return [(c['op'], None) for c in changes]
    after, found = copy.deepcopy(main), []
    for change in changes:
        file, record = change['file'], change['record']
        key = identity(file, record)
        rows = records(file, after[file]) if file in after else []
        old = next((row for row in rows if key is not None and identity(file, row) == key), None)
        found.append(('edit' if old is not None else 'add', copy.deepcopy(old)))
        apply(after, [change])
    return found


def _item(deps, sub_id, email, created_at, changes, main):
    source = 'main' if main is not None else 'sent'
    return {'id': sub_id, 'email': email, 'createdAt': created_at,
            'changes': [_summary(deps, c, op, source, before) for c, (op, before) in zip(changes, _against(main, changes))]}


def _preview_url(settings):
    """The map in survey preview mode. Locally it has to be told which port the review page is on."""
    url = f'{settings.map_origin}/?preview=survey'
    admin = urlparse(settings.admin_origin)
    if admin.hostname in ('localhost', '127.0.0.1') and admin.port:
        url += f'&admin-port={admin.port}'
    return url


@router.get('/admin/api/survey')
async def list_surveys(deps: Deps = Depends(get_deps), _: str = Depends(require_admin)):
    rows = await deps.db.all("SELECT * FROM submissions WHERE kind = 'survey' AND status = 'pending' "
                             'ORDER BY created_at, id')
    main = await _main_curated(deps) if rows else None
    items = [_item(deps, row['id'], row['submitter_email'], row['created_at'], json.loads(row['payload'])['changes'], main)
             for row in rows]
    return {'items': items, 'ready': deps.github is not None, 'previewUrl': _preview_url(deps.settings),
            'categories': {key: value.get('label', key) for key, value in CATEGORIES.items()}}


# Reviewers fix or drop changes before approving. The surveyor stays the submitter; the payload notes who edited it.
@router.patch('/admin/api/survey/{sub_id}')
async def edit_survey(sub_id: str, request: Request, deps: Deps = Depends(get_deps), email: str = Depends(require_admin)):
    body = await read_json(request, MAX_BODY)
    [sub] = await _pending(deps, [sub_id])
    changes, now = body.get('changes'), deps.now()
    if not isinstance(changes, list):
        raise ApiError(422, 'changes must be a list')
    if len(changes) > MAX_CHANGES:
        raise ApiError(422, f'a survey holds at most {MAX_CHANGES} changes')
    clean, errors = [], []
    for n, change in enumerate(changes, 1):
        checked, problems = check_change(n, change, now)
        clean.append(checked)
        errors += problems
    if errors:
        raise ApiError(422, *errors)
    payload = {**sub['payload'], 'changes': clean, 'editedBy': email, 'editedAt': utc_iso(now)}
    await deps.db.execute('UPDATE submissions SET payload = ? WHERE id = ?', (json.dumps(payload, ensure_ascii=False), sub_id))
    return _item(deps, sub_id, sub['submitter_email'], sub['created_at'], clean, await _main_curated(deps))


@router.post('/admin/api/survey/approve')
async def approve_surveys(request: Request, deps: Deps = Depends(get_deps), _: str = Depends(require_admin)):
    subs = await _pending(deps, _ids(await read_json(request, 10_000)))
    if any(not _changes(sub) for sub in subs):
        raise ApiError(422, 'this survey has no changes left: reject it instead')
    if deps.github is None:
        raise ApiError(503, 'GitHub is not set up yet: add the GITHUB_TOKEN secret')
    try:
        commit, message = await publish(deps, subs)
    except Invalid as e:
        errors = e.general + [p for own in e.by_submission.values() for p in own]
        return JSONResponse({'errors': errors, 'submissions': e.by_submission}, status_code=422)
    except httpx.HTTPError as e:
        status = getattr(getattr(e, 'response', None), 'status_code', None)
        raise ApiError(502, f'GitHub did not accept the commit ({status or "no answer"}), check GITHUB_TOKEN') from None
    now = utc_iso(deps.now())
    for sub in subs:
        await deps.db.execute("UPDATE submissions SET status = 'approved', reviewed_at = ?, commit_sha = ? WHERE id = ?",
                              (now, commit, sub['id']))
    return {'status': 'approved', 'commit': commit, 'message': message.splitlines()[0]}


@router.post('/admin/api/survey/reject')
async def reject_surveys(request: Request, deps: Deps = Depends(get_deps), _: str = Depends(require_admin)):
    body = await read_json(request, 10_000)
    note = body.get('note')
    if note is not None and (not isinstance(note, str) or len(note) > 300):
        raise ApiError(422, 'note must be text of at most 300 characters')
    for sub in await _pending(deps, _ids(body)):
        await set_status(deps.db, sub['id'], 'rejected', deps.now(), note.strip() if note and note.strip() else None)
    return {'status': 'rejected'}
