from dataclasses import dataclass
from datetime import datetime
from typing import Awaitable, Callable

from fastapi import Request

from app.settings import Settings


@dataclass
class Deps:
    db: object                     # storage.db.Db
    public: object                 # storage.files.Files, served at settings.public_base
    private: object                # storage.files.Files, never public
    settings: Settings
    now: Callable[[], datetime]
    turnstile: Callable[[str, str], Awaitable[bool]]
    google: Callable[[str], Awaitable[str | None]]
    venues: dict[str, str]
    github: object = None          # app.github.GitHub, None until GITHUB_TOKEN is set
    stalls: object = None          # app.stalls.Stalls, the fest stalls on the map site


def get_deps(request: Request) -> Deps:
    return request.app.state.deps
