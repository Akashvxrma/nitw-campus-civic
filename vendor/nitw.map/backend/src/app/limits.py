async def allow(db, scope, who, day, limit):
    """Count one attempt; False once `limit` attempts were already counted today."""
    key = f'{scope}:{who}:{day}'
    row = await db.one('SELECT hits FROM counters WHERE key = ?', (key,))
    if row is None:
        await db.execute('INSERT INTO counters (key, hits, day) VALUES (?, 1, ?)', (key, day))
        return True
    if row['hits'] >= limit:
        return False
    await db.execute('UPDATE counters SET hits = hits + 1 WHERE key = ?', (key,))
    return True


async def hits(db, scope, who, day):
    row = await db.one('SELECT hits FROM counters WHERE key = ?', (f'{scope}:{who}:{day}',))
    return row['hits'] if row else 0


async def count(db, scope, who, day):
    await db.execute('INSERT INTO counters (key, hits, day) VALUES (?, 1, ?) '
                     'ON CONFLICT (key) DO UPDATE SET hits = hits + 1', (f'{scope}:{who}:{day}', day))
