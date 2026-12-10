"""Serve approved files (events.json, posters) from the public store. Pending posters live in a
separate store that this route can't reach."""
import re

from fastapi import APIRouter, Depends, Response

from app.deps import Deps, get_deps
from app.publish import FEED_KEY

router = APIRouter()

FILE_CSP = "default-src 'none'; sandbox"
# Only names this app writes, so a disk store on a server can't be walked with ../ either.
SERVED = re.compile(r'events\.json|posters/(?:[0-9A-Z]{26}|[2-9a-z]{5})-[0-9a-f]{8}\.(?:jpg|png|webp)')


def cache_for(key):
    if key == FEED_KEY:
        return 'public, max-age=60'
    if key.startswith('posters/'):
        return 'public, max-age=31536000, immutable'
    return 'no-store'


@router.get('/files/{key:path}')
async def public_file(key: str, deps: Deps = Depends(get_deps)):
    got = await deps.public.get(key) if SERVED.fullmatch(key) else None
    if got is None:
        return Response(status_code=404, headers={'Cache-Control': 'no-store'})
    return Response(got[0], media_type=got[1], headers={'Cache-Control': cache_for(key),
                                                        'Content-Security-Policy': FILE_CSP})
