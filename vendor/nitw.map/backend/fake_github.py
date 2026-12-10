"""An in-memory stand-in for app.github.GitHub, for tests and the local review server."""
import json
import pathlib


class FakeGitHub:
    def __init__(self, files):
        self.commits = {'c0': {'files': dict(files), 'parent': None, 'message': 'start', 'author': None}}
        self.main = 'c0'
        # How many times someone else pushes to main just before our ref update.
        self.races = 0

    def _add(self, parent, files, message, author):
        sha = f'c{len(self.commits)}'
        self.commits[sha] = {'files': {**self.commits[parent]['files'], **files}, 'parent': parent,
                             'message': message, 'author': author}
        return sha

    @property
    def files(self):
        return self.commits[self.main]['files']

    async def head(self, branch):
        return self.main

    async def read(self, commit, wanted):
        return {path: text for path, text in self.commits[commit]['files'].items() if wanted(path)}

    async def write(self, parent, files, message, author):
        return self._add(parent, files, message, author)

    async def move(self, branch, sha):
        if self.races:
            self.races -= 1
            self.main = self._add(self.main, {'README.md': f'edited {self.races}\n'}, 'someone else', None)
        if self.commits[sha]['parent'] != self.main:
            return False
        self.main = sha
        return True

    @classmethod
    def from_checkout(cls, root):
        root = pathlib.Path(root)
        paths = [root / 'data/categories.json', *sorted((root / 'data').glob('*/*.json'))]
        return cls({str(p.relative_to(root)): p.read_text() for p in paths})


def parsed(fake, path):
    return json.loads(fake.files[path])
