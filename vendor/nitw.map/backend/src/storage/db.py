"""The only way app code reaches a database. D1 now, Postgres later."""
import sqlite3
from typing import Protocol


class Db(Protocol):
    async def execute(self, sql: str, params: tuple = ()) -> None: ...
    async def all(self, sql: str, params: tuple = ()) -> list[dict]: ...
    async def one(self, sql: str, params: tuple = ()) -> dict | None: ...


class SqliteDb:
    def __init__(self, path: str = ':memory:'):
        # The test client runs the app on another thread.
        self.conn = sqlite3.connect(path, check_same_thread=False)
        self.conn.row_factory = sqlite3.Row

    async def execute(self, sql, params=()):
        self.conn.execute(sql, params)
        self.conn.commit()

    async def all(self, sql, params=()):
        return [dict(row) for row in self.conn.execute(sql, params).fetchall()]

    async def one(self, sql, params=()):
        rows = await self.all(sql, params)
        return rows[0] if rows else None
