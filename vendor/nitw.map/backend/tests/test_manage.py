import base64
import json

from app.event_rules import public_record
from app.publish import FEED_KEY
from app.store import get_submission, save_event
from conftest import NOW, run
from test_submit import WEBP, event


def submit(client, **overrides):
    r = client.post('/v1/events', json=event(**overrides))
    assert r.status_code == 201
    return r.json()


def auth(token):
    return {'Authorization': f'Bearer {token}'}


def go_live(deps, sub_id):
    sub = run(get_submission(deps.db, sub_id))
    run(save_event(deps.db, public_record(sub['event_id'], sub['payload'], 'scheduled'), None, NOW))
    run(deps.db.execute("UPDATE submissions SET status = 'approved' WHERE id = ?", (sub_id,)))
    return sub['event_id']


def test_get_shows_the_latest_version(client):
    s = submit(client)
    r = client.get('/v1/events/manage', headers=auth(s['token']))
    assert r.status_code == 200
    assert r.json()['status'] == 'pending' and r.json()['event']['title'] == 'DJ Night' and r.json()['live'] is None


def test_unknown_or_missing_token_is_404(client):
    assert client.get('/v1/events/manage', headers=auth('nope')).status_code == 404
    assert client.get('/v1/events/manage').status_code == 404


def test_edit_supersedes_pending_and_drops_its_poster(client, deps):
    s = submit(client)
    first = run(get_submission(deps.db, s['id']))
    r = client.patch('/v1/events/manage', headers=auth(s['token']), json=event(title='DJ Night 2', poster=None))
    assert r.status_code == 201
    assert run(get_submission(deps.db, s['id']))['status'] == 'superseded'
    assert first['poster_key'] not in deps.private.items
    new = run(get_submission(deps.db, r.json()['id']))
    assert new['status'] == 'pending' and new['event_id'] == first['event_id']
    assert new['submitter_email'] == 'music@nitw.ac.in' and new['payload']['title'] == 'DJ Night 2'


def test_edit_validates_like_submit(client):
    s = submit(client)
    r = client.patch('/v1/events/manage', headers=auth(s['token']), json=event(endsAt='2026-11-02T10:00:00+05:30'))
    assert r.status_code == 422


def test_edit_of_live_event_keeps_it_live_until_approved(client, deps):
    s = submit(client)
    go_live(deps, s['id'])
    client.patch('/v1/events/manage', headers=auth(s['token']), json=event(title='Moved'))
    body = client.get('/v1/events/manage', headers=auth(s['token'])).json()
    assert body['status'] == 'pending' and body['event']['title'] == 'Moved' and body['live']['title'] == 'DJ Night'


def test_cancel_pending_withdraws_it(client, deps):
    s = submit(client)
    r = client.delete('/v1/events/manage', headers=auth(s['token']))
    assert r.json() == {'status': 'withdrawn'}
    assert run(get_submission(deps.db, s['id']))['status'] == 'withdrawn'
    assert deps.private.items == {}


def test_cancel_live_event_is_immediate_and_published(client, deps):
    s = submit(client)
    event_id = go_live(deps, s['id'])
    assert client.delete('/v1/events/manage', headers=auth(s['token'])).json() == {'status': 'cancelled'}
    feed = json.loads(deps.public.items[FEED_KEY][0])
    assert feed == [dict(feed[0], id=event_id, status='cancelled')]


def test_cancelled_event_cannot_be_edited(client, deps):
    s = submit(client)
    go_live(deps, s['id'])
    client.delete('/v1/events/manage', headers=auth(s['token']))
    assert client.patch('/v1/events/manage', headers=auth(s['token']), json=event()).status_code == 409


def test_editing_a_waiting_event_keeps_its_poster(client, deps):
    s = submit(client)
    body = {k: v for k, v in event(title='Renamed').items() if k != 'poster'}
    r = client.patch('/v1/events/manage', headers=auth(s['token']), json=body)
    edited = run(get_submission(deps.db, r.json()['id']))
    assert edited['poster_key'] and deps.private.items[edited['poster_key']][0] == WEBP
    assert len(deps.private.items) == 1
