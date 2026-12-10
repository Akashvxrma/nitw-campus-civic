from datetime import datetime, timezone

import pytest

from app.event_rules import check_email, check_event, public_record

NOW = datetime(2026, 11, 1, 6, 30, tzinfo=timezone.utc)
VENUES = {'way/1': 'Main Building'}


def body(**overrides):
    return {'title': 'DJ Night', 'organizer': 'Music Club', 'category': 'music', 'anchor': 'way/1',
            'room': 'Hall 2', 'startsAt': '2026-11-02T18:00:00+05:30', 'endsAt': '2026-11-02T21:00:00+05:30',
            **overrides}


def test_valid_event_builds_a_clean_record():
    record, errors = check_event(body(title='  DJ   Night ', description=' Bring friends. '), VENUES, NOW)
    assert errors == []
    assert record == {'title': 'DJ Night', 'anchor': 'way/1', 'room': 'Hall 2', 'category': 'music',
                      'startsAt': '2026-11-02T18:00:00+05:30', 'endsAt': '2026-11-02T21:00:00+05:30',
                      'organizer': 'Music Club', 'description': 'Bring friends.'}


def test_overnight_event_is_valid():
    _, errors = check_event(body(startsAt='2026-11-02T22:00:00+05:30', endsAt='2026-11-03T02:00:00+05:30'), VENUES, NOW)
    assert errors == []


def test_html_is_kept_as_plain_text():
    record, errors = check_event(body(title='<img src=x onerror=alert(1)>'), VENUES, NOW)
    assert errors == [] and record['title'] == '<img src=x onerror=alert(1)>'


@pytest.mark.parametrize('overrides, message', [
    ({'title': '   '}, 'title is required'),
    ({'title': 'x' * 81}, 'title must be at most 80'),
    ({'organizer': None}, 'organizer is required'),
    ({'room': 'r' * 41}, 'room must be at most 40'),
    ({'description': 'd' * 501}, 'description must be at most 500'),
    ({'category': 'party'}, 'category must be one of'),
    ({'anchor': 'way/999'}, 'choose a building'),
    ({'startsAt': '2026-11-02T18:00'}, 'startsAt must be a date and time with a timezone'),
    ({'endsAt': 'tomorrow'}, 'endsAt must be a date and time with a timezone'),
    ({'endsAt': '2026-11-02T17:00:00+05:30'}, 'must end after it starts'),
    ({'endsAt': '2026-11-20T18:00:00+05:30'}, 'at most 14 days'),
    ({'startsAt': '2026-10-01T18:00:00+05:30', 'endsAt': '2026-10-01T20:00:00+05:30'}, 'already ended'),
    ({'startsAt': '2027-04-01T18:00:00+05:30', 'endsAt': '2027-04-01T20:00:00+05:30'}, '120 days ahead'),
    ({'title': 42}, 'title must be text'),
    ({'anchor': ['way/1']}, 'choose a building'),
    ({'category': {'x': 1}}, 'category must be one of'),
    ({'startsAt': 1730000000}, 'startsAt must be a date and time with a timezone'),
])
def test_invalid_events(overrides, message):
    _, errors = check_event(body(**overrides), VENUES, NOW)
    assert any(message in e for e in errors), errors


def test_public_record_has_fixed_order_and_no_empty_fields():
    record, _ = check_event(body(room=None), VENUES, NOW)
    full = public_record('E1', record, 'scheduled', 'https://files.test/p.webp')
    assert list(full) == ['id', 'title', 'anchor', 'category', 'status', 'startsAt', 'endsAt', 'organizer', 'poster']


@pytest.mark.parametrize('value, ok', [
    ('club@nitw.ac.in', True), (' Club@Gmail.com ', True), ('no-at-sign', False), ('a@b', False),
    ('a b@c.in', False), (None, False), ('x' * 250 + '@a.in', False),
])
def test_check_email(value, ok):
    email, error = check_email(value)
    assert (error is None) is ok
    if ok:
        assert email == value.strip().lower()


def test_show_from_is_kept_when_given():
    record, errors = check_event(body(showFrom='2026-10-30T18:00:00+05:30'), VENUES, NOW)
    assert errors == [] and record['showFrom'] == '2026-10-30T18:00:00+05:30'
    record, _ = check_event(body(), VENUES, NOW)
    assert 'showFrom' not in record


@pytest.mark.parametrize('value', ['2026-11-02T19:00:00+05:30', '2026-10-15T18:00:00+05:30', 'tomorrow', 5])
def test_show_from_must_be_within_two_weeks_before_the_start(value):
    _, errors = check_event(body(showFrom=value), VENUES, NOW)
    assert 'showFrom must be between 14 days before the start and the start' in errors


def test_show_from_sits_after_the_end_time():
    record = public_record('e1', {**body(), 'showFrom': '2026-10-30T18:00:00+05:30'}, 'scheduled')
    assert list(record)[list(record).index('endsAt') + 1] == 'showFrom'


def test_exact_spot_on_campus_is_kept_rounded():
    record, errors = check_event(body(at=[79.53408612, 17.98591234]), VENUES, NOW)
    assert errors == [] and record['at'] == [79.534086, 17.985912]
    assert 'at' not in check_event(body(at=''), VENUES, NOW)[0]


def test_exact_spot_off_campus_or_malformed_is_refused():
    for spot in ([17.985912, 79.534086], [80.0, 17.98], '79.53,17.98', [79.53], [79.53, 'x']):
        assert 'the exact spot must be on campus' in check_event(body(at=spot), VENUES, NOW)[1]
