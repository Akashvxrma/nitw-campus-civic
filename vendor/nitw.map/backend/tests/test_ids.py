from datetime import datetime, timedelta, timezone

from app.ids import day_of, hash_token, ip_hash, new_event_code, new_id, new_token, utc_iso

T = datetime(2026, 11, 1, 6, 30, tzinfo=timezone.utc)


def test_ids_are_ulids_that_sort_by_time():
    a, b = new_id(T), new_id(T + timedelta(milliseconds=1))
    assert len(a) == 26 and a < b and a != new_id(T)


def test_tokens_are_random_and_hashed_stably():
    t = new_token()
    assert len(t) >= 22 and t != new_token()
    assert hash_token(t) == hash_token(t) and len(hash_token(t)) == 64


def test_ip_hash_changes_daily_and_hides_the_ip():
    a = ip_hash(b'k', '1.2.3.4', '2026-11-01')
    assert len(a) == 32 and '1.2.3.4' not in a
    assert a != ip_hash(b'k', '1.2.3.4', '2026-11-02')


def test_time_formats_are_utc():
    ist = T.astimezone(timezone(timedelta(hours=5, minutes=30)))
    assert utc_iso(ist) == '2026-11-01T06:30:00Z'
    assert day_of(datetime(2026, 11, 1, 23, 0, tzinfo=timezone(timedelta(hours=5, minutes=30)))) == '2026-11-01'


def test_ids_made_in_the_same_millisecond_still_sort_in_order():
    ids = [new_id(T) for _ in range(50)]
    assert ids == sorted(ids) and len(set(ids)) == 50


def test_event_codes_are_short_and_unambiguous():
    codes = {new_event_code() for _ in range(200)}
    assert len(codes) > 190
    assert all(len(c) == 5 and not set(c) & set('01ilo') and c == c.lower() for c in codes)
