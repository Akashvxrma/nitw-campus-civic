import asyncio
from datetime import datetime, timezone

import httpx
import pytest
from fastapi.testclient import TestClient

from app.deps import Deps
from app.main import create_app
from app.settings import Settings
from app.signin import COOKIE, make_session
from app.stalls import Stalls
from storage.db import SqliteDb
from storage.files import MemoryFiles
from storage.migrate import apply_migrations

NOW = datetime(2026, 11, 1, 6, 30, tzinfo=timezone.utc)
VENUES = {'way/1': 'Main Building', 'way/2': 'Library'}
SESSION_KEY = b'session-key-for-tests-0123456789abcdef'
SETTINGS = Settings(
    public_base='https://files.test', allowed_origins=('https://map.test',),
    admin_origin='https://api.test', admin_emails=frozenset({'admin@club.test'}),
    ip_salt_key=b'salt', turnstile_secret='secret', google_client_id='client.test',
    session_key=SESSION_KEY,
    surveyor_emails=frozenset({'asha@student.nitw.ac.in', 'ravi@nitw.ac.in', 'asha@gmail.com'}))


SQUARE = {'type': 'Polygon', 'coordinates': [[[79.53, 17.98], [79.5301, 17.98], [79.5301, 17.9801], [79.53, 17.98]]]}
# The map site's features.json as the tests serve it: one stall up today (1 Nov IST), one long gone, one bench.
FEATURES = {'type': 'FeatureCollection', 'features': [
    {'type': 'Feature', 'geometry': SQUARE, 'properties': {'id': 'stall-robo', 'amenity': 'stall', 'name': 'Robotics stall',
                                                           'since': '2026-11-01', 'until': '2026-11-02'}},
    {'type': 'Feature', 'geometry': SQUARE, 'properties': {'id': 'stall-old', 'amenity': 'stall', 'name': 'Old stall',
                                                           'since': '2026-10-01', 'until': '2026-10-02'}},
    {'type': 'Feature', 'geometry': SQUARE, 'properties': {'id': 'bench-1', 'amenity': 'bench', 'name': 'Bench'}}]}


class MapSite:
    """Serves features.json like the map site, counting requests; set down=True to make it fail."""
    def __init__(self):
        self.down, self.blows, self.requests, self.features = False, False, 0, FEATURES

    def __call__(self, request):
        self.requests += 1
        assert str(request.url) == 'https://map.test/data/curated/features.json'
        if self.blows:
            raise RuntimeError('the worker cannot reach out like that')
        return httpx.Response(503) if self.down else httpx.Response(200, json=self.features)


def signed_in(email='admin@club.test', at=NOW):
    return {'cookie': f'{COOKIE}={make_session(SESSION_KEY, email, at)}'}


ADMIN = signed_in()


def run(coro):
    return asyncio.run(coro)


class Clock:
    def __init__(self):
        self.at = NOW

    def __call__(self):
        return self.at


@pytest.fixture
def clock():
    return Clock()


@pytest.fixture
def site():
    return MapSite()


@pytest.fixture
def deps(clock, site):
    db = SqliteDb()
    run(apply_migrations(db))

    async def turnstile(token, ip):
        return token == 'ok'

    async def google(token):
        return {'admin-cred': 'admin@club.test', 'stranger-cred': 'someone@else.test',
                'asha-cred': 'asha@student.nitw.ac.in', 'ravi-cred': 'ravi@nitw.ac.in',
                'meena-cred': 'meena@student.nitw.ac.in', 'gmail-cred': 'asha@gmail.com'}.get(token)

    return Deps(db=db, public=MemoryFiles(), private=MemoryFiles(), settings=SETTINGS,
                now=clock, turnstile=turnstile, google=google, venues=VENUES,
                stalls=Stalls(SETTINGS.map_origin, transport=httpx.MockTransport(site)))


@pytest.fixture
def client(deps):
    return TestClient(create_app(deps))
