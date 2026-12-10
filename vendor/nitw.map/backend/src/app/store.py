import json

from app.ids import new_event_code, utc_iso
from app.event_rules import parse_time


def _decode(row, key):
    if row is not None and row.get(key) is not None:
        row[key] = json.loads(row[key])
    return row


async def insert_submission(db, *, id, kind, payload, ip_hash, now, email=None, name=None,
                            event_id=None, token_hash=None, poster_key=None):
    await db.execute(
        'INSERT INTO submissions (id, kind, status, payload, submitter_email, submitter_name, ip_hash, '
        'event_id, edit_token_hash, poster_key, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
        (id, kind, 'pending', json.dumps(payload, ensure_ascii=False), email, name, ip_hash,
         event_id, token_hash, poster_key, utc_iso(now)))


async def new_event_id(db):
    for _ in range(20):
        code = new_event_code()
        if not await db.one('SELECT 1 AS taken FROM events WHERE id = ? UNION SELECT 1 FROM submissions WHERE event_id = ?',
                            (code, code)):
            return code
    raise RuntimeError('no free event id')


async def get_submission(db, id):
    return _decode(await db.one('SELECT * FROM submissions WHERE id = ?', (id,)), 'payload')


async def latest_for_token(db, token_hash):
    row = await db.one(
        "SELECT * FROM submissions WHERE kind = 'event' AND edit_token_hash = ? "
        'ORDER BY created_at DESC, id DESC LIMIT 1', (token_hash,))
    return _decode(row, 'payload')


async def set_status(db, id, status, now, note=None):
    await db.execute('UPDATE submissions SET status = ?, reviewed_at = ?, review_note = ? WHERE id = ?',
                     (status, utc_iso(now), note, id))


async def get_event(db, id):
    return _decode(await db.one('SELECT * FROM events WHERE id = ?', (id,)), 'data')


async def save_event(db, record, poster_key, now):
    values = (json.dumps(record, ensure_ascii=False), record['status'],
              utc_iso(parse_time(record['startsAt'])), utc_iso(parse_time(record['endsAt'])),
              poster_key, utc_iso(now), record['id'])
    if await db.one('SELECT id FROM events WHERE id = ?', (record['id'],)):
        await db.execute('UPDATE events SET data = ?, status = ?, starts_at = ?, ends_at = ?, poster_key = ?, '
                         'updated_at = ? WHERE id = ?', values)
    else:
        await db.execute('INSERT INTO events (data, status, starts_at, ends_at, poster_key, updated_at, id) '
                         'VALUES (?, ?, ?, ?, ?, ?, ?)', values)
