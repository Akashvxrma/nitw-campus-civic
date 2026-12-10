import pytest

from app.settings import Settings


def test_health(client):
    assert client.get('/health').json() == {'ok': True}


def test_docs_are_not_exposed(client):
    assert client.get('/docs').status_code == 404
    assert client.get('/openapi.json').status_code == 404


def test_settings_from_env():
    env = {'PUBLIC_BASE': 'https://map-api.sdcnitw.in/files/', 'ALLOWED_ORIGINS': 'https://map.sdcnitw.in, http://localhost:8765',
           'ADMIN_ORIGIN': 'https://map-api.sdcnitw.in', 'ADMIN_EMAILS': 'A@x.in,b@y.in', 'IP_SALT_KEY': 'k',
           'TURNSTILE_SECRET': 't', 'GOOGLE_CLIENT_ID': 'c.apps.googleusercontent.com',
           'SESSION_KEY': 's'}
    s = Settings.from_env(env.get)
    assert s.public_base == 'https://map-api.sdcnitw.in/files'
    assert s.allowed_origins == ('https://map.sdcnitw.in', 'http://localhost:8765')
    assert s.map_origin == 'https://map.sdcnitw.in'
    assert s.admin_emails == {'a@x.in', 'b@y.in'}
    assert s.ip_salt_key == b'k'
    assert s.google_client_id == 'c.apps.googleusercontent.com' and s.session_key == b's'
    # Survey and GitHub settings are optional, so the events API runs before they are set up.
    assert s.surveyor_emails == frozenset() and s.github_token == ''
    assert s.github_repo == 'sdc-nitw/nitw.map' and s.github_branch == 'main'
    more = Settings.from_env({**env, 'SURVEYOR_EMAILS': 'A@nitw.ac.in, b@student.nitw.ac.in', 'GITHUB_TOKEN': 'g', 'GITHUB_REPO': 'a/b',
                              'GITHUB_BRANCH': 'trunk'}.get)
    assert more.surveyor_emails == {'a@nitw.ac.in', 'b@student.nitw.ac.in'}
    assert (more.github_token, more.github_repo, more.github_branch) == ('g', 'a/b', 'trunk')


def test_settings_missing_value_fails_loudly():
    with pytest.raises(RuntimeError, match='ADMIN_EMAILS'):
        Settings.from_env({'PUBLIC_BASE': 'x', 'ALLOWED_ORIGINS': 'x', 'ADMIN_ORIGIN': 'x'}.get)
