import base64
import json

import httpx
import pytest

from app.github import GitHub
from conftest import run


class Api:
    """A pretend api.github.com that records every call."""

    def __init__(self, ref_status=200):
        self.calls, self.ref_status = [], ref_status
        self.blobs = {'b1': '[]\n', 'b2': '{"a": 1}'}

    def __call__(self, request):
        body = json.loads(request.content) if request.content else None
        self.calls.append((request.method, request.url.path, body, request.headers))
        path = request.url.path.removeprefix('/repos/sdc-nitw/nitw.map')
        if path == '/git/ref/heads/main':
            return httpx.Response(200, json={'object': {'sha': 'c1', 'type': 'commit'}})
        if path == '/git/commits/c1':
            return httpx.Response(200, json={'sha': 'c1', 'tree': {'sha': 't1'}})
        if path == '/git/trees/t1':
            assert request.url.params['recursive'] == '1'
            return httpx.Response(200, json={'truncated': False, 'tree': [
                {'path': 'data/curated/places.json', 'type': 'blob', 'sha': 'b1'},
                {'path': 'data/raw/buildings.json', 'type': 'blob', 'sha': 'b2'},
                {'path': 'README.md', 'type': 'blob', 'sha': 'b3'},
                {'path': 'data', 'type': 'tree', 'sha': 't2'}]})
        if path.startswith('/git/blobs/') and request.method == 'GET':
            sha = path.rsplit('/', 1)[1]
            return httpx.Response(200, json={'sha': sha, 'encoding': 'base64',
                                             'content': base64.b64encode(self.blobs[sha].encode()).decode()})
        if path == '/git/blobs':
            return httpx.Response(201, json={'sha': f'new-{len(self.calls)}'})
        if path == '/git/trees':
            return httpx.Response(201, json={'sha': 't9'})
        if path == '/git/commits':
            return httpx.Response(201, json={'sha': 'c9'})
        if path == '/git/refs/heads/main':
            if self.ref_status == 422:
                return httpx.Response(422, json={'message': 'Update is not a fast forward'})
            return httpx.Response(self.ref_status, json={'object': {'sha': body['sha']}})
        return httpx.Response(404, json={'message': 'Not Found'})


def client(api):
    return GitHub('secret-token', 'sdc-nitw/nitw.map', transport=httpx.MockTransport(api))


def test_reads_the_wanted_files_at_one_commit():
    api = Api()
    gh = client(api)
    assert run(gh.head('main')) == 'c1'
    files = run(gh.read('c1', lambda p: p.startswith('data/')))
    assert files == {'data/curated/places.json': '[]\n', 'data/raw/buildings.json': '{"a": 1}'}
    method, _, _, headers = api.calls[0]
    assert method == 'GET' and headers['authorization'] == 'Bearer secret-token'
    assert headers['accept'] == 'application/vnd.github+json' and headers['user-agent']


def test_unchanged_blobs_are_not_fetched_twice():
    api = Api()
    gh = client(api)
    run(gh.read('c1', lambda p: p.startswith('data/')))
    before = len(api.calls)
    run(gh.read('c1', lambda p: p.startswith('data/')))
    assert [c[1].rsplit('/', 2)[-2] for c in api.calls[before:]] == ['commits', 'trees']


def test_writes_blobs_then_tree_then_commit_and_moves_the_branch_without_force():
    api = Api()
    gh = client(api)
    author = {'name': 'nitw-map bot', 'email': 'bot@example.invalid'}
    sha = run(gh.write('c1', {'data/curated/rooms.json': '[1]\n'}, 'survey: add X', author))
    assert sha == 'c9'
    kinds = [(m, p.removeprefix('/repos/sdc-nitw/nitw.map')) for m, p, _, _ in api.calls]
    assert kinds == [('GET', '/git/commits/c1'), ('POST', '/git/blobs'), ('POST', '/git/trees'), ('POST', '/git/commits')]
    blob, tree, commit = (c[2] for c in api.calls[1:])
    assert blob == {'content': '[1]\n', 'encoding': 'utf-8'}
    assert tree['base_tree'] == 't1'
    assert tree['tree'] == [{'path': 'data/curated/rooms.json', 'mode': '100644', 'type': 'blob', 'sha': 'new-2'}]
    assert commit == {'message': 'survey: add X', 'tree': 't9', 'parents': ['c1'], 'author': author,
                      'committer': author}
    assert run(gh.move('main', 'c9')) is True
    assert api.calls[-1][0] == 'PATCH' and api.calls[-1][2] == {'sha': 'c9', 'force': False}


def test_a_branch_that_moved_is_reported_not_raised():
    assert run(client(Api(ref_status=422)).move('main', 'c9')) is False


def test_other_failures_raise():
    with pytest.raises(httpx.HTTPStatusError):
        run(client(Api(ref_status=403)).move('main', 'c9'))
