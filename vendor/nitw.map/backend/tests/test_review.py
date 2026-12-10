import base64
import json

import pytest

from app.publish import FEED_KEY
from app.store import get_event, get_submission
from conftest import ADMIN, run
from test_manage import auth, submit
from test_submit import WEBP, event

WRITE = {**ADMIN, 'origin': 'https://api.test'}
PNG = b'\x89PNG\r\n\x1a\n' + b'1' * 40


def approve(client, sub_id):
    return client.post(f'/admin/api/submissions/{sub_id}/approve', headers=WRITE, json={})


def feed(deps):
    return json.loads(deps.public.items[FEED_KEY][0])


def test_review_api_needs_admin(client):
    s = submit(client)
    assert client.get('/admin/api/submissions').status_code == 403
    assert client.post(f'/admin/api/submissions/{s["id"]}/approve', json={}).status_code == 403


def test_list_and_detail(client):
    s = submit(client)
    items = client.get('/admin/api/submissions?status=pending&kind=event', headers=ADMIN).json()['items']
    assert [i['id'] for i in items] == [s['id']]
    assert items[0]['venue'] == 'Main Building' and items[0]['hasPoster'] and not items[0]['isEdit']
    detail = client.get(f'/admin/api/submissions/{s["id"]}', headers=ADMIN).json()
    assert detail['email'] == 'music@nitw.ac.in' and detail['event']['title'] == 'DJ Night'
    assert detail['mapUrl'] == 'https://map.test/?to=Main%20Building' and detail['warnings'] == []
    assert client.get('/admin/api/submissions/nope', headers=ADMIN).status_code == 404


def test_poster_is_served_to_admin_only(client):
    s = submit(client)
    r = client.get(f'/admin/api/submissions/{s["id"]}/poster', headers=ADMIN)
    assert r.content == WEBP and r.headers['content-type'] == 'image/webp'
    assert r.headers['x-content-type-options'] == 'nosniff'
    assert client.get(f'/admin/api/submissions/{s["id"]}/poster').status_code == 403


def test_approve_publishes_event_and_poster(client, deps):
    s = submit(client)
    r = approve(client, s['id'])
    assert r.status_code == 200
    published = r.json()['event']
    assert published['status'] == 'scheduled' and published['poster'].startswith('https://files.test/posters/')
    key = published['poster'].removeprefix('https://files.test/')
    assert deps.public.items[key][0] == WEBP and deps.public.items[key][2] == 'public, max-age=31536000, immutable'
    assert deps.private.items == {}
    assert feed(deps) == [published]
    assert 'music@nitw.ac.in' not in deps.public.items[FEED_KEY][0].decode()
    assert run(get_submission(deps.db, s['id']))['status'] == 'approved'


def test_approving_twice_is_409_and_feed_unchanged(client, deps):
    s = submit(client)
    approve(client, s['id'])
    before = deps.public.items[FEED_KEY]
    assert approve(client, s['id']).status_code == 409
    assert deps.public.items[FEED_KEY] is before


def test_superseded_version_cannot_be_approved(client):
    s = submit(client)
    client.patch('/v1/events/manage', headers=auth(s['token']), json=event(title='Newer'))
    assert approve(client, s['id']).status_code == 409


def test_edit_without_poster_keeps_the_live_poster(client, deps):
    s = submit(client)
    first = approve(client, s['id']).json()['event']
    r = client.patch('/v1/events/manage', headers=auth(s['token']), json=event(title='Moved', poster=None))
    second = approve(client, r.json()['id']).json()['event']
    assert second['poster'] == first['poster'] and second['title'] == 'Moved'
    assert first['poster'].removeprefix('https://files.test/') in deps.public.items
    assert client.get(f'/admin/api/submissions/{r.json()["id"]}', headers=ADMIN).json()['isEdit'] is True


def test_edit_with_new_poster_replaces_the_old_file(client, deps):
    s = submit(client)
    first = approve(client, s['id']).json()['event']
    r = client.patch('/v1/events/manage', headers=auth(s['token']), json=event(poster=base64.b64encode(PNG).decode()))
    second = approve(client, r.json()['id']).json()['event']
    assert second['poster'] != first['poster'] and second['poster'].endswith('.png')
    assert first['poster'].removeprefix('https://files.test/') not in deps.public.items


def test_reject_drops_poster_and_keeps_note(client, deps):
    s = submit(client)
    r = client.post(f'/admin/api/submissions/{s["id"]}/reject', headers=WRITE, json={'note': 'wrong venue'})
    assert r.json() == {'status': 'rejected'}
    sub = run(get_submission(deps.db, s['id']))
    assert sub['status'] == 'rejected' and sub['review_note'] == 'wrong venue' and deps.private.items == {}
    assert client.post(f'/admin/api/submissions/{s["id"]}/reject', headers=WRITE, json={}).status_code == 409


def test_reject_note_is_limited(client):
    s = submit(client)
    r = client.post(f'/admin/api/submissions/{s["id"]}/reject', headers=WRITE, json={'note': 'x' * 301})
    assert r.status_code == 422


def test_duplicate_submission_is_flagged(client):
    a = submit(client)
    b = submit(client)
    warnings = client.get(f'/admin/api/submissions/{b["id"]}', headers=ADMIN).json()['warnings']
    assert any('duplicate' in w and a['id'] in w for w in warnings)


def test_overlap_in_same_room_is_flagged(client):
    approve(client, submit(client)['id'])
    other = submit(client, title='Quiz', organizer='Quiz Club', startsAt='2026-11-02T20:00:00+05:30',
                   endsAt='2026-11-02T22:00:00+05:30')
    warnings = client.get(f'/admin/api/submissions/{other["id"]}', headers=ADMIN).json()['warnings']
    assert any('overlaps "DJ Night"' in w for w in warnings)
    elsewhere = submit(client, title='Quiz', room='Hall 9', startsAt='2026-11-02T20:00:00+05:30',
                       endsAt='2026-11-02T22:00:00+05:30')
    assert client.get(f'/admin/api/submissions/{elsewhere["id"]}', headers=ADMIN).json()['warnings'] == []


def test_approved_poster_and_feed_are_served_publicly(client):
    s = submit(client)
    published = approve(client, s['id']).json()['event']
    path = '/files/' + published['poster'].removeprefix('https://files.test/')
    assert client.get(path).content == WEBP
    assert client.get('/files/events.json').json() == [published]


def fields(**overrides):
    return {k: v for k, v in event(**overrides).items() if k not in ('email', 'turnstile', 'poster')}


def edit(client, sub_id, headers=WRITE, **changes):
    return client.patch(f'/admin/api/submissions/{sub_id}', headers=headers, json=changes)


def test_reviewer_edits_every_field(client, deps):
    s = submit(client)
    changed = fields(title='Fest Night', room='Open air', category='culture', anchor='way/2', organizer='Cultural Club',
                     startsAt='2026-11-03T18:00:00+05:30', endsAt='2026-11-03T22:00:00+05:30',
                     showFrom='2026-10-31T18:00:00+05:30', description='Big one')
    r = edit(client, s['id'], **changed)
    assert r.status_code == 200 and r.json()['event']['title'] == 'Fest Night' and r.json()['venue'] == 'Library'
    published = approve(client, s['id']).json()['event']
    for key in ('title', 'room', 'category', 'anchor', 'organizer', 'startsAt', 'endsAt', 'showFrom', 'description'):
        assert published[key] == changed[key], key
    assert published['poster'].endswith('.webp')


def test_reviewer_edit_is_validated(client, deps):
    s = submit(client)
    r = edit(client, s['id'], **fields(endsAt='2026-11-02T17:00:00+05:30'))
    assert r.status_code == 422 and 'the event must end after it starts' in r.json()['errors']
    assert run(get_submission(deps.db, s['id']))['payload']['endsAt'] == '2026-11-02T21:00:00+05:30'


def test_reviewer_replaces_and_removes_poster(client, deps):
    s = submit(client)
    edit(client, s['id'], **fields(), poster=base64.b64encode(PNG).decode())
    assert client.get(f'/admin/api/submissions/{s["id"]}/poster', headers=ADMIN).content == PNG
    assert len(deps.private.items) == 1
    r = edit(client, s['id'], **fields(), poster=None)
    assert r.json()['hasPoster'] is False and deps.private.items == {}
    assert 'poster' not in approve(client, s['id']).json()['event']


def test_removing_the_poster_of_a_live_event(client, deps):
    s = submit(client)
    first = approve(client, s['id']).json()['event']
    r = client.patch('/v1/events/manage', headers=auth(s['token']), json=event(poster=None))
    edit(client, r.json()['id'], **fields(), poster=None)
    second = approve(client, r.json()['id']).json()['event']
    assert 'poster' not in second
    assert first['poster'].removeprefix('https://files.test/') not in deps.public.items


def test_only_pending_events_can_be_edited(client):
    s = submit(client)
    approve(client, s['id'])
    assert edit(client, s['id'], **fields()).status_code == 409
    assert edit(client, 'nope', **fields()).status_code == 404


def test_edit_needs_reviewer_and_same_origin(client):
    s = submit(client)
    assert edit(client, s['id'], headers={}, **fields()).status_code == 403
    assert edit(client, s['id'], headers=ADMIN, **fields()).status_code == 403


def test_venues_list_for_reviewers(client):
    assert client.get('/admin/api/venues').status_code == 403
    assert client.get('/admin/api/venues', headers=ADMIN).json() == {'venues': [
        {'anchor': 'way/2', 'name': 'Library'}, {'anchor': 'way/1', 'name': 'Main Building'},
        {'anchor': 'stall-robo', 'name': 'Robotics stall'}]}


def takedown(client, event_id, headers=WRITE):
    return client.post(f'/admin/api/events/{event_id}/takedown', headers=headers, json={})


def test_takedown_removes_from_feed(client, deps):
    s = submit(client)
    published = approve(client, s['id']).json()['event']
    assert takedown(client, published['id'], headers=ADMIN).status_code == 403
    r = takedown(client, published['id'])
    assert r.status_code == 200 and feed(deps) == []
    assert published['poster'].removeprefix('https://files.test/') not in deps.public.items
    assert takedown(client, published['id']).status_code == 409
    assert takedown(client, 'nope').status_code == 404


def test_a_reviewer_edits_a_published_event(client, deps):
    s = submit(client)
    published = approve(client, s['id']).json()['event']
    edit = lambda headers=WRITE: client.post(f'/admin/api/events/{published["id"]}/edit', headers=headers, json={})
    assert edit(ADMIN).status_code == 403
    r = edit()
    assert r.status_code == 201
    draft = r.json()['id']
    assert edit().json()['id'] == draft
    shown = client.get(f'/admin/api/submissions/{draft}', headers=ADMIN).json()
    assert shown['hasPoster'] and shown['posterIsLive']
    live_key = published['poster'].removeprefix('https://files.test/')
    got = client.get(f'/admin/api/submissions/{draft}/poster', headers=ADMIN)
    assert got.status_code == 200 and got.content == deps.public.items[live_key][0]
    assert feed(deps)[0]['title'] == published['title']

    body = {**event(title='Moved'), 'anchor': published['anchor']}
    assert client.patch(f'/admin/api/submissions/{draft}', headers=WRITE, json=body).status_code == 200
    approve(client, draft)
    after = feed(deps)
    assert [e['title'] for e in after] == ['Moved']
    assert after[0]['id'] == published['id'] and after[0]['poster'] == published['poster']
    # The club's own edit link still reaches the event.
    assert client.get('/v1/events/manage', headers=auth(s['token'])).json()['event']['title'] == 'Moved'
    assert client.post('/admin/api/events/nope/edit', headers=WRITE, json={}).status_code == 404
    takedown(client, published['id'])
    assert edit().status_code == 409


def test_a_taken_down_event_stays_down(client, deps):
    s = submit(client)
    published = approve(client, s['id']).json()['event']
    pending = client.patch('/v1/events/manage', headers=auth(s['token']), json=event(title='Again')).json()
    takedown(client, published['id'])
    assert run(get_submission(deps.db, pending['id']))['status'] == 'withdrawn'
    assert client.patch('/v1/events/manage', headers=auth(s['token']), json=event()).status_code == 409
    client.delete('/v1/events/manage', headers=auth(s['token']))
    assert feed(deps) == []
    assert run(get_event(deps.db, published['id']))['status'] == 'removed'


def test_approving_an_edit_of_a_removed_event_is_refused(client, deps):
    s = submit(client)
    published = approve(client, s['id']).json()['event']
    pending = client.patch('/v1/events/manage', headers=auth(s['token']), json=event(title='Again')).json()
    run(deps.db.execute("UPDATE events SET status = 'removed' WHERE id = ?", (published['id'],)))
    r = approve(client, pending['id'])
    assert r.status_code == 409 and r.json()['errors'] == ['this event was taken down']


def test_published_list(client, clock):
    a = submit(client, title='Soon')
    approve(client, a['id'])
    b = submit(client, title='Gone')
    gone = approve(client, b['id']).json()['event']
    takedown(client, gone['id'])
    items = client.get('/admin/api/events', headers=ADMIN).json()['items']
    assert [i['title'] for i in items] == ['Soon'] and items[0]['venue'] == 'Main Building'
    assert items[0]['link'].endswith(f"/event/{items[0]['id']}")
    assert client.get('/admin/api/events').status_code == 403


def test_import_queues_a_pending_event_with_its_poster(client, deps):
    body = event(poster=base64.b64encode(WEBP).decode())
    body.pop('turnstile', None); body.pop('email', None)
    r = client.post('/admin/api/import-event', headers=WRITE, json=body)
    assert r.status_code == 201
    sub = run(get_submission(deps.db, r.json()['id']))
    assert sub['status'] == 'pending' and sub['submitter_email'] == 'admin@club.test' and sub['poster_key']
    assert deps.private.items[sub['poster_key']][0] == WEBP
    assert deps.public.items.get(FEED_KEY) is None, 'nothing is published by an import'


def test_import_is_for_admins_and_checks_like_a_submission(client):
    assert client.post('/admin/api/import-event', json=event()).status_code == 403
    bad = event(); bad['anchor'] = 'way/0'
    r = client.post('/admin/api/import-event', headers=WRITE, json=bad)
    assert r.status_code == 422 and 'building' in r.text
