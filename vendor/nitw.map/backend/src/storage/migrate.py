"""Apply migrations/*.sql in order. Production D1 uses `wrangler d1 migrations apply` on the same files."""
import pathlib
from datetime import datetime, timezone

MIGRATIONS = pathlib.Path(__file__).resolve().parents[2] / 'migrations'


async def apply_migrations(db, directory=MIGRATIONS):
    await db.execute('CREATE TABLE IF NOT EXISTS schema_migrations (name TEXT PRIMARY KEY, applied_at TEXT NOT NULL)')
    done = {r['name'] for r in await db.all('SELECT name FROM schema_migrations')}
    applied = []
    for path in sorted(pathlib.Path(directory).glob('*.sql')):
        if path.name in done:
            continue
        for statement in path.read_text().split(';'):
            if statement.strip():
                await db.execute(statement)
        stamp = datetime.now(timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')
        await db.execute('INSERT INTO schema_migrations (name, applied_at) VALUES (?, ?)', (path.name, stamp))
        applied.append(path.name)
    return applied
