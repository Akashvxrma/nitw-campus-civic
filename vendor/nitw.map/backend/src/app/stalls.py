"""Fest stalls, read from the map site's features.json. A stall is a venue from 00:00 IST on its `since`
day to 23:59 IST on its `until` day, so clubs can only pick one while it is up."""
from datetime import date, timedelta, timezone

import httpx

IST = timezone(timedelta(hours=5, minutes=30))
KEEP = timedelta(seconds=60)
UNCHECKED = 'the stall list could not be checked just now, try again in a minute'


def _day(value):
    try:
        return date.fromisoformat(value)
    except (TypeError, ValueError):
        return None


class Stalls:
    def __init__(self, map_origin, transport=None):
        self.url, self.transport = f'{map_origin}/data/curated/features.json', transport
        self.kept, self.fetched = None, None

    async def _fetch(self):
        async with httpx.AsyncClient(timeout=5, transport=self.transport) as c:
            response = await c.get(self.url, headers={'User-Agent': 'nitw-map-api'})
        response.raise_for_status()
        found = {}
        for f in response.json().get('features', []):
            p = f.get('properties') or {}
            if p.get('amenity') == 'stall' and isinstance(p.get('id'), str) and isinstance(p.get('name'), str):
                found[p['id']] = {'name': p['name'], 'since': _day(p.get('since')), 'until': _day(p.get('until'))}
        return found

    async def all(self, now):
        """Every stall by id, or None when the map site has never answered. A failed refresh keeps the last copy."""
        if self.fetched is None or now - self.fetched >= KEEP:
            try:
                self.kept = await self._fetch()
            except Exception:  # noqa: BLE001 - whatever goes wrong out there, an event check must never fail with it
                pass
            self.fetched = now
        return self.kept


def up(stall, now):
    today = now.astimezone(IST).date()
    return bool(stall['since'] and stall['until'] and stall['since'] <= today <= stall['until'])


async def event_venues(deps, now):
    """The venues an event may name right now, and whether the stalls among them could be checked."""
    stalls = await deps.stalls.all(now) if deps.stalls else {}
    if stalls is None:
        return deps.venues, False
    return {**deps.venues, **{key: s['name'] for key, s in stalls.items() if up(s, now)}}, True


async def venue_names(deps):
    """Names for showing a venue: every building, and every stall even after its dates."""
    stalls = await deps.stalls.all(deps.now()) if deps.stalls else {}
    return {**deps.venues, **{key: s['name'] for key, s in (stalls or {}).items()}}
