import json
from datetime import timedelta

import pytest

from app.settings import Settings
from app.store import get_submission
from conftest import run

PASS = {'authorization': 'Bearer asha-cred'}


def room(**overrides):
    return {'anchor': 'way/1', 'floor': 2, 'kind': 'seminar', 'name': 'Seminar Hall (CSE)', **overrides}


def bike_parking(**props):
    return {'type': 'Feature', 'geometry': {'type': 'Point', 'coordinates': [79.53, 17.98]},
            'properties': {'amenity': 'bicycle_parking', 'category': 'parking', **props}}


def body(*changes, **extra):
    return {'changes': list(changes) or [{'file': 'rooms.json', 'op': 'add', 'record': room()}], **extra}


def post(client, payload=None, headers=PASS):
    return client.post('/v1/survey', json=body() if payload is None else payload, headers=headers)


def bearer(cred):
    return {'authorization': f'Bearer {cred}'}


def test_a_listed_surveyor_stores_a_pending_survey(client, deps):
    r = post(client)
    assert r.status_code == 201 and r.json()['count'] == 1
    sub = run(get_submission(deps.db, r.json()['id']))
    assert sub['kind'] == 'survey' and sub['status'] == 'pending'
    assert sub['submitter_email'] == 'asha@student.nitw.ac.in' and sub['submitter_name'] is None
    assert sub['payload']['changes'] == [{'file': 'rooms.json', 'op': 'add', 'record': room()}]
    assert sub['ip_hash']


@pytest.mark.parametrize('headers', [{}, bearer(''), bearer('forged'), {'authorization': 'asha-cred'}])
def test_no_valid_google_sign_in_is_401(client, deps, headers):
    r = post(client, headers=headers)
    assert r.status_code == 401 and 'sign in' in r.json()['errors'][0]
    assert client.get('/v1/survey/me', headers=headers).status_code == 401
    assert run(deps.db.all('SELECT id FROM submissions')) == []


@pytest.mark.parametrize('cred', ['gmail-cred', 'meena-cred', 'stranger-cred'])
def test_accounts_outside_the_college_or_the_list_are_403(client, deps, cred):
    # gmail is on the list but not a college address; meena is a student who isn't on the list.
    r = post(client, headers=bearer(cred))
    assert r.status_code == 403 and "can't send surveys" in r.json()['errors'][0]
    assert client.get('/v1/survey/me', headers=bearer(cred)).status_code == 403
    assert run(deps.db.all('SELECT id FROM submissions')) == []


@pytest.mark.parametrize('cred, email', [('asha-cred', 'asha@student.nitw.ac.in'), ('ravi-cred', 'ravi@nitw.ac.in'),
                                         ('admin-cred', 'admin@club.test')])
def test_staff_students_and_reviewers_may_survey(client, cred, email):
    assert post(client, headers=bearer(cred)).status_code == 201
    r = client.get('/v1/survey/me', headers=bearer(cred))
    assert r.status_code == 200 and r.json() == {'email': email}


def test_closed_until_surveyors_are_listed(client, deps):
    deps.settings = Settings(**{**deps.settings.__dict__, 'surveyor_emails': frozenset()})
    r = post(client)
    assert r.status_code == 404 and r.json()['errors'] == ['online surveys are not open']
    assert client.get('/v1/survey/me', headers=PASS).status_code == 404


def test_each_surveyor_can_send_thirty_a_day(client, clock):
    for _ in range(30):
        assert post(client).status_code == 201
    r = post(client)
    assert r.status_code == 429 and 'tomorrow' in r.json()['errors'][0]
    assert post(client, headers=bearer('ravi-cred')).status_code == 201
    clock.at += timedelta(days=1)
    assert post(client).status_code == 201


def test_who_am_i_is_rate_limited_per_network(client):
    for _ in range(100):
        assert client.get('/v1/survey/me', headers=bearer('forged')).status_code == 401
    assert client.get('/v1/survey/me', headers=PASS).status_code == 429


def test_preflight_lets_the_map_send_a_bearer_token(client):
    r = client.options('/v1/survey', headers={'origin': 'https://map.test', 'access-control-request-method': 'POST',
                                              'access-control-request-headers': 'content-type,authorization'})
    assert r.status_code == 200
    allowed = r.headers['access-control-allow-headers'].lower()
    assert 'authorization' in allowed and 'x-survey-passcode' not in allowed


def test_body_size_and_change_count_are_capped(client, deps):
    big = body(padding='x' * 300_000)
    assert post(client, big).status_code == 413
    many = body(*[{'file': 'rooms.json', 'op': 'add', 'record': room(name=f'Room {n}')} for n in range(201)])
    r = post(client, many)
    assert r.status_code == 422 and '200' in r.json()['errors'][0]
    assert post(client, body(*many['changes'][:200])).status_code == 201


def test_each_record_is_validated_on_its_own(client, deps):
    r = post(client, body({'file': 'rooms.json', 'op': 'add', 'record': room()},
                          {'file': 'places.json', 'op': 'edit', 'record': {'anchor': 'way/1', 'category': 'nope'}},
                          {'file': 'events.json', 'op': 'add', 'record': {}},
                          {'file': 'rooms.json', 'op': 'remove', 'record': room()},
                          {'file': 'paths.json', 'op': 'add', 'record': {'type': 'Feature'}}))
    assert r.status_code == 422
    errors = r.json()['errors']
    assert any(e.startswith('change 2 (places.json)') and 'unknown category nope' in e for e in errors), errors
    assert any(e.startswith('change 3') and 'file' in e for e in errors), errors
    assert any(e.startswith('change 4') and 'add or edit' in e for e in errors), errors
    assert any(e.startswith('change 5 (paths.json)') for e in errors), errors
    assert not any(e.startswith('change 1 ') for e in errors), errors
    assert run(deps.db.all('SELECT id FROM submissions')) == []


def test_new_features_paths_and_works_get_an_id(client, deps):
    path = {'type': 'Feature', 'geometry': {'type': 'LineString', 'coordinates': [[79.53, 17.98], [79.531, 17.981]]},
            'properties': {'highway': 'footway', 'access': 'open'}}
    r = post(client, body({'file': 'features.json', 'op': 'add', 'record': bike_parking()},
                          {'file': 'features.json', 'op': 'add', 'record': bike_parking(id='bp-7')},
                          {'file': 'paths.json', 'op': 'add', 'record': path},
                          {'file': 'construction.json', 'op': 'add',
                           'record': {'anchor': 'way/1', 'since': '2026-10-01'}}))
    assert r.status_code == 201, r.json()
    records = [c['record'] for c in run(get_submission(deps.db, r.json()['id']))['payload']['changes']]
    assert records[0]['properties']['id'].startswith('bicycle_parking-')
    assert records[1]['properties']['id'] == 'bp-7'
    assert records[2]['properties']['id'].startswith('path-')
    assert records[3]['id'].startswith('con-')
    assert len({records[0]['properties']['id'], records[2]['properties']['id'], records[3]['id']}) == 3


def test_a_retried_send_is_stored_once(client, deps):
    first = post(client, body(key='k-123'))
    again = post(client, body(key='k-123'))
    assert first.status_code == 201 and again.status_code == 201
    assert again.json()['id'] == first.json()['id']
    assert len(run(deps.db.all("SELECT id FROM submissions WHERE kind = 'survey'"))) == 1
    assert post(client, body(key='k-456')).json()['id'] != first.json()['id']


def test_stored_payload_is_plain_json(client, deps):
    r = post(client)
    row = run(deps.db.one('SELECT payload FROM submissions WHERE id = ?', (r.json()['id'],)))
    assert json.loads(row['payload'])['changes'][0]['file'] == 'rooms.json'
