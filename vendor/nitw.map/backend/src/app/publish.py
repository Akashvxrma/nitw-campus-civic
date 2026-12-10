import json
from datetime import timedelta

from app.ids import utc_iso

FEED_KEY = 'events.json'


async def build_feed(db, now):
    rows = await db.all("SELECT data FROM events WHERE ends_at >= ? AND status != 'removed' ORDER BY starts_at, id",
                        (utc_iso(now - timedelta(days=1)),))
    return [json.loads(row['data']) for row in rows]


async def publish_feed(deps):
    feed = await build_feed(deps.db, deps.now())
    body = json.dumps(feed, ensure_ascii=False, separators=(',', ':')).encode()
    await deps.public.put(FEED_KEY, body, 'application/json', 'public, max-age=60')
