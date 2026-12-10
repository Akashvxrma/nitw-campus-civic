import base64

from app.ids import hash_token
from app.store import get_submission
from conftest import run

WEBP = b'RIFF\x00\x00\x00\x00WEBPVP8 ' + b'0' * 40


def event(**overrides):
    return {'email': 'music@nitw.ac.in', 'organizer': 'Music Club', 'title': 'DJ Night', 'category': 'music',
            'anchor': 'way/1', 'room': 'Hall 2', 'startsAt': '2026-11-02T18:00:00+05:30',
            'endsAt': '2026-11-02T21:00:00+05:30', 'turnstile': 'ok',
            'poster': base64.b64encode(WEBP).decode(), **overrides}


def test_submission_is_stored_pending_with_private_poster(client, deps):
    r = client.post('/v1/events', json=event())
    assert r.status_code == 201
    sub = run(get_submission(deps.db, r.json()['id']))
    assert sub['status'] == 'pending' and sub['kind'] == 'event'
    assert sub['submitter_email'] == 'music@nitw.ac.in'
    assert sub['edit_token_hash'] == hash_token(r.json()['token'])
    assert sub['payload']['title'] == 'DJ Night' and 'email' not in sub['payload']
    assert deps.private.items[sub['poster_key']][0] == WEBP
    assert deps.public.items == {}


def test_poster_is_optional(client, deps):
    r = client.post('/v1/events', json=event(poster=None))
    assert r.status_code == 201
    assert run(get_submission(deps.db, r.json()['id']))['poster_key'] is None


def test_failed_spam_check_stores_nothing(client, deps):
    r = client.post('/v1/events', json=event(turnstile='bad'))
    assert r.status_code == 403 and 'spam check' in r.json()['errors'][0]
    assert run(deps.db.all('SELECT id FROM submissions')) == []


def test_all_problems_are_reported_together(client):
    r = client.post('/v1/events', json=event(email='x', title='', poster=base64.b64encode(b'<svg/>').decode()))
    assert r.status_code == 422
    errors = ' | '.join(r.json()['errors'])
    assert 'email' in errors and 'title is required' in errors and 'JPEG, PNG or WebP' in errors


def test_eleventh_submission_in_a_day_is_refused(client):
    codes = [client.post('/v1/events', json=event()).status_code for _ in range(61)]
    assert codes == [201] * 60 + [429]


def test_body_must_be_a_json_object(client):
    assert client.post('/v1/events', content=b'nope', headers={'content-type': 'application/json'}).status_code == 400
    assert client.post('/v1/events', json=[1, 2]).status_code == 400


def test_oversized_body_is_refused(client):
    r = client.post('/v1/events', content=b'{"a":"' + b'x' * 2_200_001 + b'"}', headers={'content-type': 'application/json'})
    assert r.status_code == 413


def test_cors_allows_only_the_map(client):
    ok = client.options('/v1/events', headers={'Origin': 'https://map.test', 'Access-Control-Request-Method': 'POST'})
    assert ok.headers.get('access-control-allow-origin') == 'https://map.test'
    other = client.options('/v1/events', headers={'Origin': 'https://evil.test', 'Access-Control-Request-Method': 'POST'})
    assert 'access-control-allow-origin' not in other.headers


def test_event_ids_are_five_characters_and_never_reused(client, deps, monkeypatch):
    import app.store
    codes = iter(['abc23', 'abc23', 'xyz99'])
    monkeypatch.setattr(app.store, 'new_event_code', lambda: next(codes))
    first = run(get_submission(deps.db, client.post('/v1/events', json=event()).json()['id']))
    second = run(get_submission(deps.db, client.post('/v1/events', json=event()).json()['id']))
    assert (first['event_id'], second['event_id']) == ('abc23', 'xyz99')
