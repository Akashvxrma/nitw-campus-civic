import base64
import json
import time
from datetime import timedelta

import jwt
import pytest
from cryptography.hazmat.primitives.asymmetric import rsa

from app.signin import COOKIE, GOOGLE_CERTS, GoogleVerifier, make_session, session_email
from conftest import ADMIN, NOW, SESSION_KEY, run, signed_in

KEY = rsa.generate_private_key(public_exponent=65537, key_size=2048)
OTHER = rsa.generate_private_key(public_exponent=65537, key_size=2048)
JWK = dict(json.loads(jwt.algorithms.RSAAlgorithm.to_jwk(KEY.public_key())), kid='k1')
ORIGIN = {'origin': 'https://api.test'}


def token(key=KEY, kid='k1', **claims):
    body = {'email': 'Admin@Club.test', 'email_verified': True, 'aud': 'client.test',
            'iss': 'https://accounts.google.com', 'exp': int(time.time()) + 60, **claims}
    return jwt.encode(body, key, algorithm='RS256', headers={'kid': kid})


@pytest.fixture
def verifier():
    calls = []

    async def fetch_json(url):
        calls.append(url)
        return {'keys': [JWK]}

    v = GoogleVerifier('client.test', fetch_json)
    v.calls = calls
    return v


def test_google_token_gives_lowercased_email_and_caches_keys(verifier):
    assert run(verifier.email(token())) == 'admin@club.test'
    assert run(verifier.email(token(iss='accounts.google.com'))) == 'admin@club.test'
    assert verifier.calls == [GOOGLE_CERTS]


@pytest.mark.parametrize('bad', [
    lambda: token(key=OTHER),
    lambda: token(aud='other-client'),
    lambda: token(iss='https://evil.test'),
    lambda: token(exp=int(time.time()) - 10),
    lambda: token(kid='unknown'),
    lambda: token(email_verified=False),
    lambda: token(email_verified='true'),
    lambda: token(email=['admin@club.test']),
    lambda: 'not-a-jwt',
    lambda: jwt.encode({'email': 'a@b.c', 'email_verified': True, 'aud': 'client.test',
                        'iss': 'https://accounts.google.com', 'exp': int(time.time()) + 60},
                       'secret', algorithm='HS256', headers={'kid': 'k1'}),
])
def test_bad_google_tokens_are_refused(verifier, bad):
    assert run(verifier.email(bad())) is None


def test_token_with_odd_header_is_refused(verifier):
    part = lambda d: base64.urlsafe_b64encode(json.dumps(d).encode()).rstrip(b'=').decode()
    odd = f"{part({'alg': 'RS256', 'kid': ['k1']})}.{part({'email': 'a@b.c'})}.c2ln"
    assert run(verifier.email(odd)) is None


def test_session_lasts_twelve_hours():
    session = make_session(SESSION_KEY, 'admin@club.test', NOW)
    assert session_email(SESSION_KEY, session, NOW + timedelta(hours=11)) == 'admin@club.test'
    assert session_email(SESSION_KEY, session, NOW + timedelta(hours=12, seconds=1)) is None
    assert session_email(b'another-key-0123456789abcdef0123456789', session, NOW) is None
    assert session_email(SESSION_KEY, 'junk', NOW) is None


def test_sign_in_sets_a_locked_down_cookie(client):
    r = client.post('/admin/api/session', headers=ORIGIN, json={'credential': 'admin-cred'})
    assert r.json() == {'email': 'admin@club.test'}
    cookie = r.headers['set-cookie']
    assert cookie.startswith(f'{COOKIE}=')
    for part in ('HttpOnly', 'Secure', 'SameSite=strict', 'Path=/', 'Max-Age=43200'):
        assert part in cookie
    session = cookie.split(';')[0].split('=', 1)[1]
    assert client.get('/admin/api/me', headers={'cookie': f'{COOKIE}={session}'}).json() == {'email': 'admin@club.test'}


@pytest.mark.parametrize('body,headers', [
    ({'credential': 'stranger-cred'}, ORIGIN),
    ({'credential': 'forged'}, ORIGIN),
    ({'credential': ['admin-cred']}, ORIGIN),
    ({}, ORIGIN),
    ({'credential': 'admin-cred'}, {}),
    ({'credential': 'admin-cred'}, {'origin': 'https://map.test'}),
])
def test_sign_in_refuses_strangers_and_other_sites(client, body, headers):
    r = client.post('/admin/api/session', headers=headers, json=body)
    assert r.status_code == 403 and 'set-cookie' not in r.headers


def test_sign_out_clears_the_cookie(client):
    r = client.post('/admin/api/signout', headers=ORIGIN, json={})
    assert r.status_code == 200 and r.headers['set-cookie'].startswith(f'{COOKIE}="";')
    assert client.post('/admin/api/signout', json={}).status_code == 403


def test_sign_in_page_gets_the_client_id(client):
    assert client.get('/admin/api/signin').json() == {'clientId': 'client.test'}


def test_admin_guard(client, clock):
    assert client.get('/admin/api/me').status_code == 403
    assert client.get('/admin/api/me', headers={'cookie': f'{COOKIE}=junk'}).status_code == 403
    assert client.get('/admin/api/me', headers=signed_in('someone@else.test')).status_code == 403
    assert client.get('/admin/api/me', headers=ADMIN).json() == {'email': 'admin@club.test'}
    clock.at += timedelta(hours=13)
    assert client.get('/admin/api/me', headers=ADMIN).status_code == 403


def test_admin_writes_need_same_origin_json(client):
    assert client.post('/admin/api/me', headers=ADMIN, json={}).status_code == 403
    assert client.post('/admin/api/me', headers={**ADMIN, **ORIGIN}, content=b'x').status_code == 415
    assert client.post('/admin/api/me', headers={**ADMIN, **ORIGIN}, json={}).json() == {'email': 'admin@club.test'}
