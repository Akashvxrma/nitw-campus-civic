"""Online survey: surveyors signed in with Google send their drafts as a change list for review."""
import re

from fastapi import APIRouter, Depends, Request

from app.changes import FILES, GEO, props
from app.deps import Deps, get_deps
from app.errors import ApiError
from app.http import client_ip, read_json
from app.ids import day_of, ip_hash, new_id
from app.limits import allow
from app.store import insert_submission
from shared.categories import CATEGORIES
from shared.schema import validate_shapes

router = APIRouter()

MAX_BODY = 256 * 1024
MAX_CHANGES = 200
SENDS_PER_DAY = 30
CHECKS_PER_DAY = 100
COLLEGE = ('nitw.ac.in', 'student.nitw.ac.in')


async def surveyor(request, deps):
    """The signed-in surveyor's email, from a Google ID token in the Authorization header."""
    settings = deps.settings
    if not settings.surveyor_emails:
        raise ApiError(404, 'online surveys are not open')
    header = request.headers.get('authorization', '')
    token = header[7:].strip() if header.lower().startswith('bearer ') else ''
    email = await deps.google(token) if token else None
    if not email:
        raise ApiError(401, 'sign in with Google again to send surveys')
    email = email.lower()
    college = email.rsplit('@', 1)[-1] in COLLEGE
    if email not in settings.admin_emails and not (college and email in settings.surveyor_emails):
        raise ApiError(403, "this Google account can't send surveys, ask your survey lead")
    return email


def _new_ids(file, record, now):
    """Every new feature, path and works record needs an id, or a later survey can't edit it."""
    p = props(file, record)
    if not isinstance(p, dict) or p.get('id') or file not in (*GEO, 'construction.json'):
        return
    amenity = str(p.get('amenity') or '')
    prefix = {'paths.json': 'path', 'construction.json': 'con'}.get(file) or (
        amenity if re.fullmatch(r'[a-z0-9_]{1,40}', amenity) else 'poi')
    p['id'] = f'{prefix}-{new_id(now)[10:].lower()}'


def check_change(n, change, now):
    if not isinstance(change, dict) or change.get('file') not in FILES:
        return None, [f'change {n}: file must be one of {", ".join(FILES)}']
    file, op, record = change['file'], change.get('op', 'add'), change.get('record')
    if op not in ('add', 'edit'):
        return None, [f'change {n} ({file}): op must be add or edit; removals are done by hand']
    if not isinstance(record, dict):
        return None, [f'change {n} ({file}): record must be an object']
    _new_ids(file, record, now)
    blob = {'type': 'FeatureCollection', 'features': [record]} if file in GEO else [record]
    errors = [f'change {n} ({file}): {e.removeprefix(f"{file}: ").removeprefix("record 1: ")}'
              for e in validate_shapes({file: blob}, CATEGORIES)]
    return {'file': file, 'op': op, 'record': record}, errors


@router.post('/v1/survey', status_code=201)
async def submit_survey(request: Request, deps: Deps = Depends(get_deps)):
    email = await surveyor(request, deps)
    now = deps.now()
    day = day_of(now)
    who = ip_hash(deps.settings.ip_salt_key, client_ip(request), day)
    body = await read_json(request, MAX_BODY)
    changes, key = body.get('changes'), body.get('key')
    errors = []
    if key is not None and (not isinstance(key, str) or not 0 < len(key) <= 80):
        errors.append('key must be a short string')
    if not isinstance(changes, list) or not changes:
        errors.append('changes must be a non-empty list')
        changes = []
    elif len(changes) > MAX_CHANGES:
        raise ApiError(422, f'send at most {MAX_CHANGES} changes at a time')
    clean = []
    for n, change in enumerate(changes, 1):
        checked, problems = check_change(n, change, now)
        errors += problems
        clean.append(checked)
    if errors:
        raise ApiError(422, *errors)

    # The page retries once when a cold start drops the first try, so the same send can arrive twice.
    if key:
        seen = await deps.db.one("SELECT id FROM submissions WHERE kind = 'survey' AND json_extract(payload, '$.key') = ?",
                                 (key,))
        if seen:
            return {'id': seen['id'], 'count': len(clean)}
    if not await allow(deps.db, 'survey', email, day, SENDS_PER_DAY):
        raise ApiError(429, f'you have sent {SENDS_PER_DAY} surveys today, send the rest tomorrow')
    payload = {'changes': clean, **({'key': key} if key else {})}
    submission_id = new_id(now)
    await insert_submission(deps.db, id=submission_id, kind='survey', payload=payload, ip_hash=who, now=now,
                            email=email)
    return {'id': submission_id, 'count': len(clean)}


# The survey page asks this before it shows the tool, so only surveyors see it.
@router.get('/v1/survey/me')
async def who_am_i(request: Request, deps: Deps = Depends(get_deps)):
    now = deps.now()
    who = ip_hash(deps.settings.ip_salt_key, client_ip(request), day_of(now))
    if not await allow(deps.db, 'survey-me', who, day_of(now), CHECKS_PER_DAY):
        raise ApiError(429, 'too many sign-in checks from this network today, try again tomorrow')
    return {'email': await surveyor(request, deps)}
