import hashlib
import hmac
import os
import secrets
from datetime import timezone

_CROCKFORD = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'


_last = 0


def new_id(now):
    """ULID: 48-bit milliseconds then 80 random bits, so ids sort by creation time.

    Within one millisecond the next id is the previous one plus one, so order holds there too.
    """
    global _last
    value = (int(now.timestamp() * 1000) << 80) | int.from_bytes(os.urandom(10), 'big')
    if value >> 80 == _last >> 80 and value <= _last:
        value = _last + 1
    _last = value
    return ''.join(_CROCKFORD[(value >> (5 * i)) & 31] for i in reversed(range(26)))


# Event ids go in share links, so they are short: 5 characters give 28 million, with no 0/o or 1/i/l to mix up.
_SHORT = '23456789abcdefghjkmnpqrstuvwxyz'


def new_event_code():
    return ''.join(secrets.choice(_SHORT) for _ in range(5))


def new_token():
    return secrets.token_urlsafe(16)


def hash_token(token):
    return hashlib.sha256(token.encode()).hexdigest()


def ip_hash(key, ip, day):
    return hmac.new(key, f'{day}|{ip}'.encode(), hashlib.sha256).hexdigest()[:32]


def utc_iso(dt):
    return dt.astimezone(timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')


def day_of(dt):
    return dt.astimezone(timezone.utc).strftime('%Y-%m-%d')
