from datetime import timedelta

from app.event_rules import check_event
from conftest import ADMIN, NOW, run
from test_review import WRITE, approve, edit, feed, fields
from test_submit import event


def test_check_event_takes_a_stall_from_the_venue_list():
    venues = {'way/1': 'Main Building', 'stall-robo': 'Robotics stall'}
    record, errors = check_event(event(anchor='stall-robo', room=None), venues, NOW)
    assert errors == [] and record['anchor'] == 'stall-robo'
    _, errors = check_event(event(anchor='stall-x'), venues, NOW, stalls_known=False)
    assert errors == ['the stall list could not be checked just now, try again in a minute']
    _, errors = check_event(event(anchor='way/9'), venues, NOW, stalls_known=False)
    assert errors == ['the stall list could not be checked just now, try again in a minute']
    _, errors = check_event(event(anchor='stall-x'), venues, NOW)
    assert errors == ['choose a building from the list']


def test_a_club_can_hold_its_event_at_a_stall_that_is_up(client):
    r = client.post('/v1/events', json=event(anchor='stall-robo', room=None))
    assert r.status_code == 201
    items = client.get('/admin/api/submissions', headers=ADMIN).json()['items']
    assert items[0]['venue'] == 'Robotics stall'


def test_a_stall_past_its_dates_or_unknown_is_refused(client):
    for anchor in ('stall-old', 'bench-1', 'stall-nope'):
        r = client.post('/v1/events', json=event(anchor=anchor))
        assert r.status_code == 422 and r.json()['errors'] == ['choose a building from the list'], anchor


def test_a_stall_shows_until_the_end_of_its_last_day_in_india(client, clock):
    clock.at = NOW.replace(hour=18, minute=29) + timedelta(days=1)
    assert client.post('/v1/events', json=event(anchor='stall-robo', startsAt='2026-11-03T18:00:00+05:30',
                                                endsAt='2026-11-03T21:00:00+05:30')).status_code == 201
    clock.at = NOW.replace(hour=18, minute=30) + timedelta(days=1)
    assert client.post('/v1/events', json=event(anchor='stall-robo', startsAt='2026-11-03T18:00:00+05:30',
                                                endsAt='2026-11-03T21:00:00+05:30')).status_code == 422


def test_when_the_map_site_is_down_stalls_are_refused_clearly(client, site):
    site.down = True
    r = client.post('/v1/events', json=event(anchor='stall-robo'))
    assert r.status_code == 422
    assert r.json()['errors'] == ['the stall list could not be checked just now, try again in a minute']
    assert client.post('/v1/events', json=event()).status_code == 201


def test_an_unexpected_failure_fetching_stalls_never_breaks_an_event_check(client, site):
    site.blows = True
    r = client.post('/v1/events', json=event(anchor='stall-robo'))
    assert r.status_code == 422 and 'could not be checked' in r.json()['errors'][0]
    assert client.post('/v1/events', json=event()).status_code == 201, 'buildings still work'


def test_the_stall_list_is_kept_for_a_minute(client, clock, site):
    for _ in range(3):
        client.post('/v1/events', json=event(anchor='stall-robo'))
    assert site.requests == 1
    clock.at = NOW + timedelta(seconds=61)
    client.post('/v1/events', json=event(anchor='stall-robo'))
    assert site.requests == 2
    site.down = True
    clock.at = NOW + timedelta(seconds=200)
    assert client.post('/v1/events', json=event(anchor='stall-robo')).status_code == 201, 'the last good copy still counts'


def test_reviewers_see_and_pick_stalls(client, deps):
    venues = client.get('/admin/api/venues', headers=ADMIN).json()['venues']
    assert {'anchor': 'stall-robo', 'name': 'Robotics stall'} in venues
    assert all(v['anchor'] not in ('stall-old', 'bench-1') for v in venues)
    sub = client.post('/v1/events', json=event()).json()
    r = edit(client, sub['id'], **fields(anchor='stall-robo', room=None))
    assert r.status_code == 200 and r.json()['venue'] == 'Robotics stall'
    published = approve(client, sub['id']).json()['event']
    assert published['anchor'] == 'stall-robo' and feed(deps)[0]['anchor'] == 'stall-robo'
    items = client.get('/admin/api/events', headers=WRITE).json()['items']
    assert items[0]['venue'] == 'Robotics stall'
