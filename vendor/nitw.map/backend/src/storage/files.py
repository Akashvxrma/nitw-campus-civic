"""The only way app code reaches file storage. Workers KV now; disk on a server later."""
from typing import Protocol


class Files(Protocol):
    async def put(self, key: str, data: bytes, content_type: str, cache_control: str | None = None) -> None: ...
    async def get(self, key: str) -> tuple[bytes, str] | None: ...
    async def delete(self, key: str) -> None: ...


class MemoryFiles:
    def __init__(self):
        self.items: dict[str, tuple[bytes, str, str | None]] = {}

    async def put(self, key, data, content_type, cache_control=None):
        self.items[key] = (bytes(data), content_type, cache_control)

    async def get(self, key):
        item = self.items.get(key)
        return (item[0], item[1]) if item else None

    async def delete(self, key):
        self.items.pop(key, None)
