"""Reviewer sign-in. Google proves who you are once, then we hand out our own 12-hour session cookie.

The cookie is HttpOnly and SameSite=Strict, and every write also has to come from our own origin.
"""
import time
from datetime import timedelta

import httpx
import jwt

COOKIE = '__Host-review'
SESSION = timedelta(hours=12)
GOOGLE_CERTS = 'https://www.googleapis.com/oauth2/v3/certs'
GOOGLE_ISSUERS = ['accounts.google.com', 'https://accounts.google.com']


async def fetch_json(url):
    async with httpx.AsyncClient(timeout=10) as client:
        response = await client.get(url)
        response.raise_for_status()
        return response.json()


class GoogleVerifier:
    def __init__(self, client_id, fetch_json, clock=time.time):
        self.client_id, self.fetch_json, self.clock = client_id, fetch_json, clock
        self.keys, self.fetched_at = {}, 0.0

    async def _key(self, kid):
        if kid not in self.keys and self.clock() - self.fetched_at > 60:
            data = await self.fetch_json(GOOGLE_CERTS)
            self.keys = {k['kid']: jwt.PyJWK(k).key for k in data.get('keys', []) if k.get('kid')}
            self.fetched_at = self.clock()
        return self.keys.get(kid)

    async def email(self, token):
        try:
            kid = jwt.get_unverified_header(token).get('kid')
            key = await self._key(kid)
            if key is None:
                return None
            claims = jwt.decode(token, key=key, algorithms=['RS256'], audience=self.client_id,
                                issuer=GOOGLE_ISSUERS, options={'require': ['exp', 'aud', 'iss']})
        except (jwt.PyJWTError, ValueError, KeyError, TypeError):
            return None
        email = claims.get('email')
        if claims.get('email_verified') is not True or not isinstance(email, str):
            return None
        return email.lower()


def make_session(key, email, now):
    return jwt.encode({'sub': email, 'exp': int((now + SESSION).timestamp())}, key, algorithm='HS256')


def session_email(key, token, now):
    try:
        claims = jwt.decode(token, key=key, algorithms=['HS256'],
                            options={'require': ['sub', 'exp'], 'verify_exp': False})
    except jwt.PyJWTError:
        return None
    if not isinstance(claims['exp'], int) or claims['exp'] < now.timestamp():
        return None
    return claims['sub'] if isinstance(claims['sub'], str) else None
