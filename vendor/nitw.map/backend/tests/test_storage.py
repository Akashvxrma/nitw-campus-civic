import asyncio

from storage.db import SqliteDb
from storage.files import MemoryFiles
from storage.migrate import apply_migrations


def run(coro):
    return asyncio.run(coro)


def test_migrations_create_tables_once():
    db = SqliteDb()
    assert run(apply_migrations(db)) == ['0001_init.sql']
    assert run(apply_migrations(db)) == []
    names = {r['name'] for r in run(db.all("SELECT name FROM sqlite_master WHERE type = 'table'"))}
    assert {'submissions', 'events', 'counters', 'schema_migrations'} <= names


def test_db_round_trips_rows_and_nulls():
    db = SqliteDb()
    run(apply_migrations(db))
    run(db.execute('INSERT INTO counters (key, hits, day) VALUES (?, ?, ?)', ('a', 1, '2026-11-01')))
    assert run(db.one('SELECT key, hits, day FROM counters WHERE key = ?', ('a',))) == {'key': 'a', 'hits': 1, 'day': '2026-11-01'}
    assert run(db.one('SELECT key FROM counters WHERE key = ?', ('missing',))) is None


def test_memory_files_put_get_delete():
    files = MemoryFiles()
    run(files.put('a/b.webp', b'xyz', 'image/webp', 'no-store'))
    assert run(files.get('a/b.webp')) == (b'xyz', 'image/webp')
    assert files.items['a/b.webp'][2] == 'no-store'
    run(files.delete('a/b.webp'))
    run(files.delete('a/b.webp'))
    assert run(files.get('a/b.webp')) is None
