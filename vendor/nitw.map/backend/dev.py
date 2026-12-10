"""Local review server. Pretends you already signed in with Google as dev@localhost.

Surveys accept the fake Google credentials in DEV_SURVEYORS as a Bearer token, and approvals commit to an in-memory GitHub holding this checkout's data,
unless GITHUB_TOKEN is set (then they really commit to GITHUB_REPO, so be careful).

Never deployed: the Worker entry is src/worker.py. Run:
  uv run --project backend python backend/dev.py --port 8790 --seed
"""
import argparse
import asyncio
import json
import os
import pathlib
import sys
from datetime import datetime, timedelta, timezone

HERE = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(HERE / 'src'))
sys.path.insert(0, str(HERE))

import httpx  # noqa: E402
import uvicorn  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

from app.deps import Deps  # noqa: E402
from app.github import GitHub  # noqa: E402
from app.main import create_app  # noqa: E402
from app.settings import Settings  # noqa: E402
from app.signin import COOKIE, make_session  # noqa: E402
from app.stalls import Stalls  # noqa: E402
from shared.venues import VENUES  # noqa: E402
from storage.db import SqliteDb  # noqa: E402
from storage.files import MemoryFiles  # noqa: E402
from storage.migrate import apply_migrations  # noqa: E402
from fake_github import FakeGitHub  # noqa: E402

WEBP = b'RIFF\x00\x00\x00\x00WEBPVP8 ' + b'0' * 40


SESSION_KEY = b'dev-only-session-key-0123456789abcdef'
# Stand-ins for Google ID tokens; anything else counts as not signed in.
DEV_SURVEYORS = {'dev-surveyor': 'surveyor@student.nitw.ac.in', 'dev-ravi': 'ravi@nitw.ac.in'}


class SignedIn:
    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        if scope['type'] == 'http':
            cookie = f'{COOKIE}={make_session(SESSION_KEY, "dev@localhost", datetime.now(timezone.utc))}'.encode()
            headers = [h for h in scope['headers'] if h[0] != b'cookie']
            scope = dict(scope, headers=[*headers, (b'cookie', cookie)])
        await self.app(scope, receive, send)


def seed_survey(venues):
    """A survey like a real one: a seminar hall, a cabin cluster and an edit of a building on main."""
    anchor = {name: a for a, name in venues.items()}
    cabins = [{'room': 'C-21', 'teacher': 'Prof. K. V. Rao', 'wall': 'left'},
              {'room': 'C-22', 'teacher': 'Dr. P. Lakshmi', 'wall': 'left'},
              {'room': 'C-23', 'teacher': 'Dr. M. Srinivas', 'wall': 'front'},
              {'room': 'C-24', 'teacher': 'Prof. A. Ramesh', 'wall': 'right'},
              {'room': 'C-25', 'wall': 'right'}]
    return [
        {'file': 'rooms.json', 'op': 'add', 'record': {
            'anchor': anchor['Seminar Hall Complex'], 'floor': 0, 'kind': 'seminar', 'room': '101',
            'name': 'Raman Hall', 'at': [79.5297101, 17.9836162]}},
        {'file': 'rooms.json', 'op': 'add', 'record': {
            'anchor': anchor['NITW Auditorium'], 'floor': 1, 'kind': 'cluster', 'name': 'Cluster B', 'cabins': cabins,
            'at': [79.529069, 17.9839557]}},
        {'file': 'places.json', 'op': 'edit', 'record': {
            'anchor': anchor['Central Library, NITW'], 'levels': 3, 'short_name': 'CL',
            'note': 'Reading hall open till midnight in exam weeks'}}]


def local_stalls(seed):
    """The stalls in this checkout's features.json, as the map site would serve them; --seed adds one that is up today."""
    def answer(request):
        blob = json.loads((HERE.parent / 'data' / 'curated' / 'features.json').read_text())
        if seed:
            today = datetime.now(timezone(timedelta(hours=5, minutes=30))).date().isoformat()
            blob['features'].append({'type': 'Feature', 'geometry': {'type': 'Point', 'coordinates': [79.5294, 17.9845]},
                                     'properties': {'id': 'stall-dev', 'amenity': 'stall', 'name': 'Dev fest stall',
                                                    'since': today, 'until': today}})
        return httpx.Response(200, json=blob)
    return httpx.MockTransport(answer)


def build(port, seed, map_origin='http://localhost:8765'):
    db = SqliteDb()
    asyncio.run(apply_migrations(db))
    origin = f'http://localhost:{port}'
    public = MemoryFiles()

    async def turnstile(token, ip):
        return True

    async def google(token):
        return DEV_SURVEYORS.get(token)

    settings = Settings(public_base=f'{origin}/files', allowed_origins=(map_origin,),
                        admin_origin=origin, admin_emails=frozenset({'dev@localhost'}), ip_salt_key=b'dev',
                        turnstile_secret='dev', google_client_id='dev.apps.googleusercontent.com',
                        session_key=SESSION_KEY, surveyor_emails=frozenset(DEV_SURVEYORS.values()),
                        github_token=os.environ.get('GITHUB_TOKEN', ''),
                        github_repo=os.environ.get('GITHUB_REPO', 'sdc-nitw/nitw.map'))
    github = (GitHub(settings.github_token, settings.github_repo) if settings.github_token
              else FakeGitHub.from_checkout(HERE.parent))
    app = create_app(Deps(db=db, public=public, private=MemoryFiles(), settings=settings,
                          now=lambda: datetime.now(timezone.utc), turnstile=turnstile, google=google, venues=VENUES,
                          github=github, stalls=Stalls(map_origin, transport=local_stalls(seed))))

    @app.get('/dev/commits')
    async def commits():
        if not isinstance(github, FakeGitHub):
            return {'commits': []}
        return {'commits': [{'sha': sha, 'message': c['message']} for sha, c in github.commits.items()]}

    if seed:
        start = (datetime.now(timezone.utc) + timedelta(days=1)).replace(microsecond=0)
        import base64
        TestClient(app).post('/v1/events', json={
            'email': 'dev@club.test', 'organizer': 'Dev Club', 'title': '<img src=x onerror="window.__xss=1">',
            'category': 'talk', 'anchor': next(iter(VENUES)), 'room': 'Hall 1',
            'startsAt': start.isoformat(), 'endsAt': (start + timedelta(hours=2)).isoformat(),
            'turnstile': 'dev', 'poster': base64.b64encode(WEBP).decode()})
        TestClient(app).post('/v1/survey', headers={'Authorization': 'Bearer dev-surveyor'},
                             json={'changes': seed_survey(VENUES)})
    return SignedIn(app)


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--port', type=int, default=8790)
    parser.add_argument('--seed', action='store_true')
    parser.add_argument('--map', default='http://localhost:8765', help='where the map site is served, for the survey preview')
    args = parser.parse_args()
    uvicorn.run(build(args.port, args.seed, args.map), host='127.0.0.1', port=args.port, log_level='warning')
