import json

import pytest

from app.settings import Settings
from app.store import get_submission
from conftest import ADMIN, run
from fake_github import FakeGitHub, parsed
from test_survey import bike_parking, room

WRITE = {**ADMIN, 'origin': 'https://api.test'}


def building(fid, name, lon):
    ring = [[lon, 17.98], [lon + 0.001, 17.98], [lon + 0.001, 17.981], [lon, 17.981], [lon, 17.98]]
    return {'type': 'Feature', 'geometry': {'type': 'Polygon', 'coordinates': [ring]},
            'properties': {'@id': fid, 'building': 'yes', 'name': name}}


ROOMS = [{'anchor': 'way/1', 'floor': 1, 'kind': 'lab', 'room': '101', 'name': 'Old Lab'},
         {'anchor': 'way/1', 'floor': 1, 'kind': 'cluster', 'name': 'Cluster B', 'cabins': [{'wall': 'left'}]}]
PLACES = [{'anchor': 'way/1', 'category': 'academic', 'popular': 3, 'image': 'images/main.jpg'}]


@pytest.fixture
def github(deps):
    fake = FakeGitHub({
        'data/categories.json': json.dumps({'academic': {}, 'blocks': {}, 'parking': {}}),
        'data/raw/buildings.json': json.dumps({'type': 'FeatureCollection', 'features': [
            building('way/1', 'Main Building', 79.53), building('way/2', 'Library', 79.54)]}),
        'data/curated/rooms.json': json.dumps(ROOMS, indent=1),
        'data/curated/places.json': json.dumps(PLACES, indent=1) + '\n',
        'data/curated/features.json': '{"type":"FeatureCollection","features":[]}\n',
        'data/curated/construction.json': '[]\n',
        'README.md': 'hello\n'})
    deps.github = fake
    return fake


def send(client, *changes, cred='asha-cred'):
    r = client.post('/v1/survey', headers={'authorization': f'Bearer {cred}'}, json={'changes': [
        {'file': f, 'op': op, 'record': rec} for f, op, rec in changes]})
    assert r.status_code == 201, r.json()
    return r.json()['id']


def approve(client, *ids):
    return client.post('/admin/api/survey/approve', headers=WRITE, json={'ids': list(ids)})


def test_review_endpoints_need_a_reviewer_and_same_origin_json(client, github):
    sub = send(client, ('rooms.json', 'add', room()))
    assert client.get('/admin/api/survey').status_code == 403
    for path in ('approve', 'reject'):
        assert client.post(f'/admin/api/survey/{path}', json={'ids': [sub]}).status_code == 403
        assert client.post(f'/admin/api/survey/{path}', headers={**ADMIN, 'origin': 'https://evil.test'},
                           json={'ids': [sub]}).status_code == 403
        assert client.post(f'/admin/api/survey/{path}', headers=WRITE, content=json.dumps({'ids': [sub]}),
                           ).status_code == 415
    assert github.main == 'c0'
    assert run(get_submission(client.app.state.deps.db, sub))['status'] == 'pending'


def test_list_shows_who_when_and_a_summary_of_each_change(client, github):
    sub = send(client, ('rooms.json', 'edit', room(at=[79.5305, 17.9805])),
               ('places.json', 'add', {'anchor': 'way/2', 'category': 'blocks'}),
               ('places.json', 'add', {'anchor': 'way/1', 'category': 'blocks'}))
    items = client.get('/admin/api/survey', headers=ADMIN).json()['items']
    assert [i['id'] for i in items] == [sub]
    item = items[0]
    assert item['email'] == 'asha@student.nitw.ac.in' and item['createdAt'] == '2026-11-01T06:30:00Z'
    first, second, third = item['changes']
    assert first['file'] == 'rooms.json' and first['label'] == 'Seminar Hall (CSE)'
    assert first['building'] == 'Main Building' and first['floor'] == 2 and first['kind'] == 'seminar'
    assert first['mapUrl'] == 'https://map.test/?to=79.5305%2C17.9805'
    assert second['label'] == 'Library' and second['category'] == 'blocks'
    assert second['mapUrl'] == 'https://map.test/?to=Library'
    assert first['record'] == room(at=[79.5305, 17.9805])
    # Add or edit is decided against main, whatever the phone said.
    assert [(c['op'], c['opFrom']) for c in item['changes']] == [('add', 'main'), ('add', 'main'), ('edit', 'main')]


def test_list_says_where_to_preview(client, deps):
    body = client.get('/admin/api/survey', headers=ADMIN).json()
    assert body['previewUrl'] == 'https://map.test/?preview=survey'
    deps.settings = Settings(**{**deps.settings.__dict__, 'allowed_origins': ('http://localhost:8765',),
                                'admin_origin': 'http://localhost:8790'})
    local = client.get('/admin/api/survey', headers=ADMIN).json()['previewUrl']
    assert local == 'http://localhost:8765/?preview=survey&admin-port=8790'


def test_list_falls_back_to_what_was_sent_without_github(client):
    send(client, ('places.json', 'edit', {'anchor': 'way/2', 'category': 'blocks'}))
    [item] = client.get('/admin/api/survey', headers=ADMIN).json()['items']
    assert (item['changes'][0]['op'], item['changes'][0]['opFrom']) == ('edit', 'sent')


def test_approve_commits_the_expected_files(client, deps, github):
    sub = send(client, ('rooms.json', 'add', room()))
    r = approve(client, sub)
    assert r.status_code == 200, r.json()
    head = github.commits[github.main]
    assert r.json()['commit'] == github.main and head['parent'] == 'c0'
    assert head['message'].splitlines()[0] == 'survey: add Seminar Hall (CSE)'
    assert head['author'] == {'name': 'nitw-map bot', 'email': 'nitw-map-bot@users.noreply.github.com'}
    # Only the changed file, formatted like the rest and still without a final newline.
    changed = {p for p, t in head['files'].items() if github.commits['c0']['files'].get(p) != t}
    assert changed == {'data/curated/rooms.json'}
    assert head['files']['data/curated/rooms.json'] == json.dumps([*ROOMS, room()], indent=1, ensure_ascii=False)
    stored = run(get_submission(deps.db, sub))
    assert stored['status'] == 'approved' and stored['commit_sha'] == github.main
    assert client.get('/admin/api/survey', headers=ADMIN).json()['items'] == []
    assert approve(client, sub).status_code == 409


def test_edits_are_found_by_identity_and_keep_fields_the_form_lacks(client, github):
    sub = send(client,
               ('places.json', 'add', {'anchor': 'way/1', 'category': 'blocks', 'levels': 4}),
               ('rooms.json', 'add', {'anchor': 'way/1', 'floor': 1, 'kind': 'lab', 'room': '101', 'name': 'New Lab'}),
               ('rooms.json', 'add', {'anchor': 'way/1', 'floor': 1, 'kind': 'cluster', 'name': 'Cluster B',
                                      'cabins': [{'room': 'C-1', 'wall': 'front'}]}),
               ('rooms.json', 'edit', {'anchor': 'way/1', 'floor': 1, 'kind': 'washroom'}),
               ('rooms.json', 'add', {'anchor': 'way/1', 'floor': 1, 'kind': 'washroom'}))
    r = approve(client, sub)
    assert r.status_code == 200, r.json()
    assert parsed(github, 'data/curated/places.json') == [
        {'anchor': 'way/1', 'category': 'blocks', 'popular': 3, 'image': 'images/main.jpg', 'levels': 4}]
    rooms = parsed(github, 'data/curated/rooms.json')
    assert rooms[0]['name'] == 'New Lab' and rooms[1]['cabins'] == [{'room': 'C-1', 'wall': 'front'}]
    assert rooms[2:] == [{'anchor': 'way/1', 'floor': 1, 'kind': 'washroom'}] * 2
    message = github.commits[github.main]['message']
    assert message.splitlines()[0] == 'survey: 5 changes from 1 survey'
    assert 'edit places.json: Main Building' in message and 'add rooms.json: washroom in Main Building' in message


def test_features_are_edited_by_id(client, github):
    first = send(client, ('features.json', 'add', bike_parking(name='Old stand')))
    assert approve(client, first).status_code == 200
    [feature] = parsed(github, 'data/curated/features.json')['features']
    moved = {**feature, 'geometry': {'type': 'Point', 'coordinates': [79.531, 17.981]},
             'properties': {**feature['properties'], 'capacity': 40}}
    del moved['properties']['name']
    second = send(client, ('features.json', 'edit', moved))
    assert approve(client, second).status_code == 200
    [edited] = parsed(github, 'data/curated/features.json')['features']
    assert edited['geometry']['coordinates'] == [79.531, 17.981]
    assert edited['properties']['capacity'] == 40 and edited['properties']['name'] == 'Old stand'


def test_several_surveys_make_one_commit(client, github):
    a = send(client, ('rooms.json', 'add', room()), ('rooms.json', 'add', room(name='Lab 2', kind='lab')))
    b = send(client, ('places.json', 'add', {'anchor': 'way/2', 'category': 'blocks'}), cred='ravi-cred')
    r = approve(client, a, b)
    assert r.status_code == 200, r.json()
    head = github.commits[github.main]
    assert head['parent'] == 'c0'
    message = head['message']
    assert message.splitlines()[0] == 'survey: 3 changes from 2 surveys'
    assert 'asha' not in message and 'ravi' not in message and '@' not in message


def test_a_failed_validation_commits_nothing_and_names_the_survey(client, deps, github):
    good = send(client, ('rooms.json', 'add', room()))
    bad = send(client, ('rooms.json', 'add', room(anchor='way/99')))
    r = approve(client, good, bad)
    assert r.status_code == 422
    body = r.json()
    assert body['submissions'][bad] and 'way/99' in body['submissions'][bad][0]
    assert body['submissions'].get(good, []) == []
    assert github.main == 'c0'
    assert run(get_submission(deps.db, good))['status'] == 'pending'
    assert run(get_submission(deps.db, bad))['status'] == 'pending'


def test_clashing_surveys_are_both_named(client, github):
    a = send(client, ('rooms.json', 'add', {'anchor': 'way/1', 'floor': 1, 'kind': 'cluster', 'name': 'Cluster C',
                                            'cabins': [{'room': 'C-9', 'wall': 'left'}]}))
    b = send(client, ('rooms.json', 'add', {'anchor': 'way/1', 'floor': 1, 'kind': 'cabin', 'room': 'C-9'}))
    r = approve(client, a, b)
    assert r.status_code == 422 and r.json()['errors']
    assert github.main == 'c0'


def test_a_moved_main_is_refetched_and_retried(client, github):
    github.races = 2
    sub = send(client, ('rooms.json', 'add', room()))
    r = approve(client, sub)
    assert r.status_code == 200, r.json()
    head = github.commits[github.main]
    assert head['message'].startswith('survey: add')
    assert head['files']['README.md'] == 'edited 0\n'
    assert github.commits[head['parent']]['message'] == 'someone else'


def test_gives_up_after_three_tries(client, deps, github):
    github.races = 3
    sub = send(client, ('rooms.json', 'add', room()))
    r = approve(client, sub)
    assert r.status_code == 409 and 'try again' in r.json()['errors'][0]
    assert github.commits[github.main]['message'] == 'someone else'
    assert run(get_submission(deps.db, sub))['status'] == 'pending'


def test_reject_with_a_note(client, deps, github):
    a = send(client, ('rooms.json', 'add', room()))
    b = send(client, ('rooms.json', 'add', room(name='Other')))
    r = client.post('/admin/api/survey/reject', headers=WRITE, json={'ids': [a, b], 'note': 'wrong building'})
    assert r.status_code == 200
    for sub in (a, b):
        stored = run(get_submission(deps.db, sub))
        assert stored['status'] == 'rejected' and stored['review_note'] == 'wrong building'
    assert github.main == 'c0'


def test_unknown_or_event_ids_are_refused(client, github):
    assert approve(client, 'nope').status_code == 404
    assert approve(client).status_code == 422


def test_approve_needs_github_set_up(client, deps):
    sub = send(client, ('rooms.json', 'add', room()))
    r = approve(client, sub)
    assert r.status_code == 503 and 'GITHUB_TOKEN' in r.json()['errors'][0]


def test_survey_submissions_stay_out_of_the_event_queue(client, github):
    sub = send(client, ('rooms.json', 'add', room()))
    assert client.get('/admin/api/submissions?status=pending&kind=event', headers=ADMIN).json()['items'] == []
    assert client.get(f'/admin/api/submissions/{sub}', headers=ADMIN).status_code == 404
    assert client.post(f'/admin/api/submissions/{sub}/approve', headers=WRITE, json={}).status_code == 404


def edit(client, sub, changes, headers=WRITE):
    return client.patch(f'/admin/api/survey/{sub}', headers=headers, json={'changes': changes})


def test_list_shows_what_main_has_now_for_each_edit(client, github):
    send(client, ('rooms.json', 'add', {'anchor': 'way/1', 'floor': 1, 'kind': 'lab', 'room': '101', 'name': 'New Lab'}),
         ('places.json', 'add', {'anchor': 'way/2', 'category': 'blocks'}))
    body = client.get('/admin/api/survey', headers=ADMIN).json()
    first, second = body['items'][0]['changes']
    assert first['before'] == ROOMS[0]
    assert first['after'] == {**ROOMS[0], 'name': 'New Lab'}
    assert second['before'] is None and second['after'] == {'anchor': 'way/2', 'category': 'blocks'}
    assert body['categories']['academic'] == 'Academic'


def test_reviewers_edit_a_survey_before_approving(client, deps, github):
    sub = send(client, ('rooms.json', 'add', room()), ('rooms.json', 'add', room(name='Lab 2', kind='lab')))
    r = edit(client, sub, [{'file': 'rooms.json', 'op': 'add', 'record': room(name='Raman Hall', room='101')}])
    assert r.status_code == 200, r.json()
    item = r.json()
    assert item['id'] == sub and item['email'] == 'asha@student.nitw.ac.in'
    assert [c['record']['name'] for c in item['changes']] == ['Raman Hall']
    stored = run(get_submission(deps.db, sub))
    assert stored['submitter_email'] == 'asha@student.nitw.ac.in' and stored['status'] == 'pending'
    assert stored['payload']['editedBy'] == 'admin@club.test' and stored['payload']['editedAt'] == '2026-11-01T06:30:00Z'
    assert approve(client, sub).status_code == 200
    assert parsed(github, 'data/curated/rooms.json')[-1] == room(name='Raman Hall', room='101')


def test_an_invalid_edit_is_422_and_stores_nothing(client, deps, github):
    sub = send(client, ('rooms.json', 'add', room()))
    r = edit(client, sub, [{'file': 'rooms.json', 'op': 'add', 'record': room(floor=1.5)},
                           {'file': 'rooms.json', 'op': 'add', 'record': {'anchor': 'way/1', 'floor': 1, 'kind': 'cluster',
                                                                          'name': '', 'cabins': []}}])
    assert r.status_code == 422
    errors = r.json()['errors']
    assert 'change 1 (rooms.json): floor must be an integer' in errors
    assert any(e.startswith('change 2') and 'a cluster needs a name' in e for e in errors)
    assert run(get_submission(deps.db, sub))['payload']['changes'][0]['record'] == room()
    assert edit(client, sub, 'nope').status_code == 422


def test_only_reviewers_edit_and_only_pending_surveys(client, github):
    sub = send(client, ('rooms.json', 'add', room()))
    changes = [{'file': 'rooms.json', 'op': 'add', 'record': room(name='Other')}]
    assert edit(client, sub, changes, headers={}).status_code == 403
    assert edit(client, sub, changes, headers={**ADMIN, 'origin': 'https://evil.test'}).status_code == 403
    assert client.patch(f'/admin/api/survey/{sub}', headers=WRITE, content=json.dumps({'changes': changes})).status_code == 415
    assert edit(client, 'nope', changes).status_code == 404
    assert client.post('/admin/api/survey/reject', headers=WRITE, json={'ids': [sub]}).status_code == 200
    assert edit(client, sub, changes).status_code == 409


def test_removing_every_change_leaves_only_reject(client, deps, github):
    sub = send(client, ('rooms.json', 'add', room()))
    r = edit(client, sub, [])
    assert r.status_code == 200 and r.json()['changes'] == []
    r = approve(client, sub)
    assert r.status_code == 422 and 'reject' in r.json()['errors'][0]
    assert github.main == 'c0'
    assert client.post('/admin/api/survey/reject', headers=WRITE, json={'ids': [sub]}).status_code == 200
