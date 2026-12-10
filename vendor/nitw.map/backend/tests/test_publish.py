import json
from datetime import timedelta

from app.event_rules import public_record
from app.publish import FEED_KEY, build_feed, publish_feed
from app.store import save_event
from conftest import NOW, run


def make(event_id, start, end, status='scheduled'):
    return public_record(event_id, {'title': event_id, 'anchor': 'way/1', 'category': 'talk',
                                    'startsAt': start, 'endsAt': end, 'organizer': 'X'}, status)


def test_feed_keeps_current_and_just_ended_events_in_start_order(deps):
    run(save_event(deps.db, make('later', '2026-11-05T10:00:00+05:30', '2026-11-05T11:00:00+05:30'), None, NOW))
    run(save_event(deps.db, make('soon', '2026-11-02T10:00:00+05:30', '2026-11-02T11:00:00+05:30'), None, NOW))
    run(save_event(deps.db, make('yesterday', '2026-10-31T09:00:00+05:30', '2026-10-31T13:00:00+05:30'), None, NOW))
    run(save_event(deps.db, make('old', '2026-10-20T10:00:00+05:30', '2026-10-20T11:00:00+05:30'), None, NOW))
    run(save_event(deps.db, make('off', '2026-11-03T10:00:00+05:30', '2026-11-03T11:00:00+05:30', 'cancelled'), None, NOW))
    assert [e['id'] for e in run(build_feed(deps.db, NOW))] == ['yesterday', 'soon', 'off', 'later']


def test_publish_writes_cacheable_json_without_private_fields(deps):
    run(save_event(deps.db, make('a', '2026-11-02T10:00:00+05:30', '2026-11-02T11:00:00+05:30'), None, NOW))
    run(publish_feed(deps))
    data, mime, cache = deps.public.items[FEED_KEY]
    assert mime == 'application/json' and cache == 'public, max-age=60'
    feed = json.loads(data)
    assert feed[0]['id'] == 'a'
    assert not {'email', 'submitter_email', 'token', 'ip_hash'} & set(feed[0])


def test_empty_feed_is_an_empty_list(deps):
    run(publish_feed(deps))
    assert json.loads(deps.public.items[FEED_KEY][0]) == []


def test_taken_down_events_stay_out_of_the_feed(deps):
    run(save_event(deps.db, make('kept', '2026-11-02T10:00:00+05:30', '2026-11-02T11:00:00+05:30'), None, NOW))
    run(save_event(deps.db, make('gone', '2026-11-02T10:00:00+05:30', '2026-11-02T11:00:00+05:30', 'removed'), None, NOW))
    assert [e['id'] for e in run(build_feed(deps.db, NOW))] == ['kept']
