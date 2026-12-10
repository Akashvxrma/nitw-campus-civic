from datetime import datetime, timezone

from workers import WorkerEntrypoint, asgi

from app.deps import Deps
from app.github import GitHub
from app.jobs import daily
from app.main import create_app
from app.settings import Settings
from app.signin import GoogleVerifier, fetch_json
from app.stalls import Stalls
from app.turnstile import turnstile_checker
from shared.venues import VENUES
from worker_io import D1Db, KvFiles, WorkersFetch

_built = {}


def _deps(env):
    settings = Settings.from_env(lambda name: getattr(env, name, None))
    verifier = GoogleVerifier(settings.google_client_id, fetch_json)
    github = GitHub(settings.github_token, settings.github_repo, WorkersFetch()) if settings.github_token else None
    return Deps(db=D1Db(env.DB), public=KvFiles(env.PUBLIC), private=KvFiles(env.PRIVATE), settings=settings,
                now=lambda: datetime.now(timezone.utc), turnstile=turnstile_checker(settings.turnstile_secret),
                google=verifier.email, venues=VENUES, github=github, stalls=Stalls(settings.map_origin, WorkersFetch()))


def _app(env):
    # One app per isolate, so Google's key cache survives between requests.
    if 'app' not in _built:
        _built['app'] = create_app(_deps(env))
    return _built['app']


class Default(WorkerEntrypoint):
    async def fetch(self, request):
        return await asgi.fetch(_app(self.env), request, self.env)

    async def scheduled(self, controller, env, ctx):
        print(await daily(_app(self.env).state.deps))
