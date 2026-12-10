import json
from datetime import timedelta

from app.jobs import daily
from app.publish import FEED_KEY
from app.store import get_event, get_submission
from conftest import run
from test_manage import auth, submit
from test_review import approve, WRITE
from test_submit import event


def test_old_events_lose_poster_submission_and_email(client, deps, clock):
    s = submit(client)
    published = approve(client, s['id']).json()['event']
    clock.at += timedelta(days=32)
    assert run(daily(deps))['events'] == 1
    assert run(get_event(deps.db, published['id'])) is None
    assert run(get_submission(deps.db, s['id'])) is None
    assert deps.public.items.keys() == {FEED_KEY}
    assert json.loads(deps.public.items[FEED_KEY][0]) == []


def test_recent_events_are_kept(client, deps, clock):
    s = submit(client)
    approve(client, s['id'])
    clock.at += timedelta(days=10)
    run(daily(deps))
    assert run(get_submission(deps.db, s['id'])) is not None


def test_closed_submissions_expire_30_days_after_review(client, deps, clock):
    s = submit(client)
    client.post(f'/admin/api/submissions/{s["id"]}/reject', headers=WRITE, json={})
    clock.at += timedelta(days=29)
    run(daily(deps))
    assert run(get_submission(deps.db, s['id'])) is not None
    clock.at += timedelta(days=2)
    run(daily(deps))
    assert run(get_submission(deps.db, s['id'])) is None


def test_stale_pending_for_finished_events_is_dropped(client, deps, clock):
    s = submit(client)
    clock.at += timedelta(days=31)
    run(daily(deps))
    assert run(get_submission(deps.db, s['id'])) is None
    assert deps.private.items == {}


def test_old_counters_are_pruned(client, deps, clock):
    submit(client)
    clock.at += timedelta(days=3)
    run(daily(deps))
    assert run(deps.db.all('SELECT key FROM counters')) == []
