"""The few GitHub REST calls an approval needs. Tests and the dev server use fake_github.FakeGitHub instead."""
import base64

import httpx

API = 'https://api.github.com'


class GitHub:
    def __init__(self, token, repo, transport=None):
        self.repo, self.transport = repo, transport
        self.headers = {'Authorization': f'Bearer {token}', 'Accept': 'application/vnd.github+json',
                        'X-GitHub-Api-Version': '2022-11-28', 'User-Agent': 'nitw-map-api'}
        # Blob contents by sha: a retry after main moved only fetches the files that changed.
        self.blobs = {}

    async def _call(self, method, path, body=None, params=None, ok=(200, 201)):
        async with httpx.AsyncClient(base_url=API, headers=self.headers, timeout=20, transport=self.transport) as c:
            response = await c.request(method, f'/repos/{self.repo}{path}', json=body, params=params)
        if response.status_code not in ok:
            # GitHub says why it refused; the Worker log is the only place to see it.
            print(f'github {method} {path}: {response.status_code} {response.text[:300]}')
            response.raise_for_status()
        return response

    async def head(self, branch):
        return (await self._call('GET', f'/git/ref/heads/{branch}')).json()['object']['sha']

    async def _tree(self, commit):
        return (await self._call('GET', f'/git/commits/{commit}')).json()['tree']['sha']

    async def read(self, commit, wanted):
        tree = (await self._call('GET', f'/git/trees/{await self._tree(commit)}', params={'recursive': '1'})).json()
        files = {}
        for entry in tree['tree']:
            if entry['type'] != 'blob' or not wanted(entry['path']):
                continue
            if entry['sha'] not in self.blobs:
                blob = (await self._call('GET', f'/git/blobs/{entry["sha"]}')).json()
                self.blobs[entry['sha']] = base64.b64decode(blob['content']).decode()
            files[entry['path']] = self.blobs[entry['sha']]
        return files

    async def write(self, parent, files, message, author):
        base = await self._tree(parent)
        entries = []
        for path, text in files.items():
            blob = (await self._call('POST', '/git/blobs', {'content': text, 'encoding': 'utf-8'})).json()
            entries.append({'path': path, 'mode': '100644', 'type': 'blob', 'sha': blob['sha']})
        tree = (await self._call('POST', '/git/trees', {'base_tree': base, 'tree': entries})).json()
        commit = await self._call('POST', '/git/commits', {'message': message, 'tree': tree['sha'], 'parents': [parent],
                                                           'author': author, 'committer': author})
        return commit.json()['sha']

    async def move(self, branch, sha):
        """Fast-forward only. False when the branch moved since `sha`'s parent was read."""
        response = await self._call('PATCH', f'/git/refs/heads/{branch}', {'sha': sha, 'force': False}, ok=(200, 422))
        return response.status_code == 200
