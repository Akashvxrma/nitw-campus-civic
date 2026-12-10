"""Adapters from Cloudflare bindings to storage.db.Db and storage.files.Files. Pyodide only.

Call shapes come from spike/RESULTS.md on the spike/python-worker branch.
"""
import httpx
from js import Headers, Object, Uint8Array, fetch
from pyodide.ffi import to_js


def _js(value):
    return to_js(value, dict_converter=Object.fromEntries)


def _row(row):
    return row.to_py() if hasattr(row, 'to_py') else dict(row)


class D1Db:
    def __init__(self, binding):
        self.d1 = binding

    def _statement(self, sql, params):
        statement = self.d1.prepare(sql)
        return statement.bind(*params) if params else statement

    async def execute(self, sql, params=()):
        await self._statement(sql, params).run()

    async def all(self, sql, params=()):
        result = await self._statement(sql, params).all()
        return [_row(row) for row in result.results]

    async def one(self, sql, params=()):
        rows = await self.all(sql, params)
        return rows[0] if rows else None


class KvFiles:
    def __init__(self, namespace):
        self.kv = namespace

    async def put(self, key, data, content_type, cache_control=None):
        meta = {'contentType': content_type}
        if cache_control:
            meta['cacheControl'] = cache_control
        await self.kv.put(key, to_js(bytes(data)), _js({'metadata': meta}))

    async def get(self, key):
        got = await self.kv.getWithMetadata(key, _js({'type': 'arrayBuffer'}))
        if got.value is None:
            return None
        meta = got.metadata
        mime = (meta.contentType if meta is not None else None) or 'application/octet-stream'
        return bytes(Uint8Array.new(got.value).to_py()), mime

    async def delete(self, key):
        await self.kv.delete(key)


class WorkersFetch(httpx.AsyncBaseTransport):
    """httpx over the Workers fetch, which sends every header as given. GitHub refuses a request
    without a User-Agent, and the default transport here lost it."""

    async def handle_async_request(self, request):
        headers = Headers.new()
        for name, value in request.headers.items():
            headers.append(name, value)
        init = {'method': request.method, 'headers': headers}
        body = await request.aread()
        if body:
            init['body'] = to_js(body)
        reply = await fetch(str(request.url), _js(init))
        data = bytes(Uint8Array.new(await reply.arrayBuffer()).to_py())
        return httpx.Response(reply.status, headers={'content-type': reply.headers.get('content-type') or ''},
                              content=data, request=request)
