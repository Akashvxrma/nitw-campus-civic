import json
from datetime import timedelta

from app.event_rules import parse_time
from app.ids import day_of, utc_iso
from app.publish import publish_feed

KEEP = timedelta(days=30)


async def daily(deps):
    now = deps.now()
    cutoff = utc_iso(now - KEEP)
    gone = {'events': 0, 'submissions': 0}

    for row in await deps.db.all('SELECT id, poster_key FROM events WHERE ends_at < ?', (cutoff,)):
        if row['poster_key']:
            await deps.public.delete(row['poster_key'])
        for sub in await deps.db.all('SELECT poster_key FROM submissions WHERE event_id = ?', (row['id'],)):
            if sub['poster_key']:
                await deps.private.delete(sub['poster_key'])
        await deps.db.execute('DELETE FROM submissions WHERE event_id = ?', (row['id'],))
        await deps.db.execute('DELETE FROM events WHERE id = ?', (row['id'],))
        gone['events'] += 1

    closed = await deps.db.all("SELECT id, poster_key FROM submissions WHERE status IN ('rejected', 'withdrawn', "
                               "'superseded') AND reviewed_at < ?", (cutoff,))
    stale = [row for row in await deps.db.all("SELECT id, poster_key, payload FROM submissions WHERE status = 'pending' "
                                              "AND kind = 'event' AND created_at < ?", (cutoff,))
             if parse_time(json.loads(row['payload'])['endsAt']) < now]
    for row in closed + stale:
        if row['poster_key']:
            await deps.private.delete(row['poster_key'])
        await deps.db.execute('DELETE FROM submissions WHERE id = ?', (row['id'],))
        gone['submissions'] += 1

    await deps.db.execute('DELETE FROM counters WHERE day < ?', (day_of(now - timedelta(days=2)),))
    await publish_feed(deps)
    return gone
