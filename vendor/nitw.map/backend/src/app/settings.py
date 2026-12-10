from dataclasses import dataclass


@dataclass(frozen=True)
class Settings:
    public_base: str
    allowed_origins: tuple[str, ...]
    admin_origin: str
    admin_emails: frozenset[str]
    ip_salt_key: bytes
    turnstile_secret: str
    google_client_id: str
    session_key: bytes
    # Optional, so the events API keeps running before surveys are set up.
    surveyor_emails: frozenset[str] = frozenset()
    github_token: str = ''
    github_repo: str = 'sdc-nitw/nitw.map'
    github_branch: str = 'main'

    @property
    def map_origin(self):
        return self.allowed_origins[0]

    @classmethod
    def from_env(cls, get):
        def need(name):
            value = get(name)
            if not value:
                raise RuntimeError(f'missing setting {name}')
            return str(value)

        def items(name):
            return [part.strip() for part in need(name).split(',') if part.strip()]

        return cls(
            public_base=need('PUBLIC_BASE').rstrip('/'),
            allowed_origins=tuple(items('ALLOWED_ORIGINS')),
            admin_origin=need('ADMIN_ORIGIN').rstrip('/'),
            admin_emails=frozenset(e.lower() for e in items('ADMIN_EMAILS')),
            ip_salt_key=need('IP_SALT_KEY').encode(),
            turnstile_secret=need('TURNSTILE_SECRET'),
            google_client_id=need('GOOGLE_CLIENT_ID'),
            session_key=need('SESSION_KEY').encode(),
            surveyor_emails=frozenset(e.strip().lower() for e in str(get('SURVEYOR_EMAILS') or '').split(',') if e.strip()),
            github_token=str(get('GITHUB_TOKEN') or ''),
            github_repo=str(get('GITHUB_REPO') or cls.github_repo),
            github_branch=str(get('GITHUB_BRANCH') or cls.github_branch),
        )
