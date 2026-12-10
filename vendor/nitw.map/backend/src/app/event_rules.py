import re
from datetime import datetime, timedelta

from app.stalls import UNCHECKED
from shared.schema import CAMPUS_BOUNDS, EVENT_CATEGORIES, coordinate, validate_shapes

LIMITS = {'title': 80, 'organizer': 60, 'room': 40, 'description': 500}
ORDER = ('id', 'title', 'anchor', 'at', 'room', 'category', 'status', 'startsAt', 'endsAt', 'showFrom', 'organizer', 'poster',
         'description')
EARLIEST_SHOW = timedelta(days=14)
MAX_AHEAD = timedelta(days=120)
MAX_LENGTH = timedelta(days=14)
EMAIL = re.compile(r'^[^@\s]+@[^@\s]+\.[^@\s]+$')


def parse_time(value):
    try:
        parsed = datetime.fromisoformat(value)
    except (TypeError, ValueError):
        return None
    return parsed if parsed.utcoffset() is not None else None


def check_email(value):
    email = value.strip().lower() if isinstance(value, str) else ''
    if not email or len(email) > 254 or not EMAIL.match(email):
        return None, 'enter a valid email address'
    return email, None


def public_record(event_id, record, status, poster=None):
    full = {**record, 'id': event_id, 'status': status, 'poster': poster}
    return {key: full[key] for key in ORDER if full.get(key) is not None}


def check_event(body, venues, now, stalls_known=True):
    errors = []

    def text(name, required=True):
        value = body.get(name)
        if isinstance(value, str) and not value.strip():
            value = None
        if value is None:
            if required:
                errors.append(f'{name} is required')
            return None
        if not isinstance(value, str):
            errors.append(f'{name} must be text')
            return None
        value = value.strip() if name == 'description' else ' '.join(value.split())
        if len(value) > LIMITS[name]:
            errors.append(f'{name} must be at most {LIMITS[name]} characters')
        return value

    record = {'title': text('title'), 'anchor': body.get('anchor'), 'room': text('room', False),
              'category': body.get('category'), 'startsAt': None, 'endsAt': None,
              'organizer': text('organizer'), 'description': text('description', False)}
    if not isinstance(record['category'], str) or record['category'] not in EVENT_CATEGORIES:
        errors.append('category must be one of ' + ', '.join(sorted(EVENT_CATEGORIES)))
    if not isinstance(record['anchor'], str) or record['anchor'] not in venues:
        errors.append('choose a building from the list' if stalls_known else UNCHECKED)

    start, end = parse_time(body.get('startsAt')), parse_time(body.get('endsAt'))
    for name, value in (('startsAt', start), ('endsAt', end)):
        if value is None:
            errors.append(f'{name} must be a date and time with a timezone')
        else:
            record[name] = value.isoformat()
    if start and end:
        if end <= start:
            errors.append('the event must end after it starts')
        elif end - start > MAX_LENGTH:
            errors.append('an event can last at most 14 days')
        if end <= now:
            errors.append('the event has already ended')
        if start - now > MAX_AHEAD:
            errors.append('events can be added at most 120 days ahead')
    if body.get('showFrom') not in (None, ''):
        shown = parse_time(body['showFrom']) if isinstance(body['showFrom'], str) else None
        if shown is None or (start and not start - EARLIEST_SHOW <= shown <= start):
            errors.append('showFrom must be between 14 days before the start and the start')
        else:
            record['showFrom'] = shown.isoformat()

    if body.get('at') not in (None, ''):
        spot = body['at']
        (west, south), (east, north) = CAMPUS_BOUNDS
        if not coordinate(spot) or not (west <= spot[0] <= east and south <= spot[1] <= north):
            errors.append('the exact spot must be on campus')
        else:
            record['at'] = [round(float(n), 6) for n in spot]

    record = {key: value for key, value in record.items() if value is not None}
    if not errors:
        errors += validate_shapes({'events.json': [public_record('check', record, 'scheduled')]}, {})
    return record, errors
