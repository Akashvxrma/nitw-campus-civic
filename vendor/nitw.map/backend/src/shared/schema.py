"""Validate public curated record shapes before semantic checks or publication."""
import math
import json
import re
from datetime import date, datetime, timedelta

EVENT_CATEGORIES = {'music', 'talk', 'sports', 'culture', 'workshop', 'other'}
ROOM_KINDS = {'cabin', 'classroom', 'seminar', 'lab', 'office', 'washroom', 'other', 'cluster'}
WALLS = {'left', 'front', 'right', 'back'}


def cabin_errors(cabins):
    if not isinstance(cabins, list) or not cabins:
        return ['a cluster needs at least one cabin']
    errors = []
    for n, cabin in enumerate(cabins, 1):
        if not isinstance(cabin, dict):
            errors.append(f'cabin {n} must be an object')
        elif any(k in cabin and not isinstance(cabin[k], str) for k in ('room', 'teacher')):
            errors.append(f'cabin {n}: number and teacher must be text')
        elif cabin.get('wall') not in WALLS:
            errors.append(f'cabin {n}: wall must be left, front, right or back')
    return errors


# Same box as CAMPUS_BOUNDS in js/geo.js.
CAMPUS_BOUNDS = ((79.5263, 17.9780), (79.5376, 17.9888))


def coordinate(value):
    return (isinstance(value, list) and len(value) == 2
            and all(type(n) in (float, int) and math.isfinite(n) for n in value)
            and abs(value[0]) <= 180 and abs(value[1]) <= 90)


def geometry(value):
    if not isinstance(value, dict):
        return False
    kind, c = value.get('type'), value.get('coordinates')
    line = lambda v: isinstance(v, list) and len(v) >= 2 and all(coordinate(p) for p in v)
    ring = lambda v: line(v) and len(v) >= 4 and v[0] == v[-1]
    polygon = lambda v: isinstance(v, list) and bool(v) and all(ring(r) for r in v)
    if kind == 'Point':
        return coordinate(c)
    if kind == 'LineString':
        return line(c)
    if kind == 'Polygon':
        return polygon(c)
    if kind == 'MultiPolygon':
        return isinstance(c, list) and bool(c) and all(polygon(p) for p in c)
    if kind == 'MultiLineString':
        return isinstance(c, list) and bool(c) and all(line(p) for p in c)
    return False


def validate_shapes(curated, categories):
    errors = []
    for filename, blob in curated.items():
        geo = filename in ('paths.json', 'features.json')
        if geo:
            if not isinstance(blob, dict) or blob.get('type') != 'FeatureCollection' or not isinstance(blob.get('features'), list):
                errors.append(f'{filename}: expected a GeoJSON FeatureCollection')
                continue
            records = blob['features']
        else:
            if not isinstance(blob, list):
                errors.append(f'{filename}: expected an array of records')
                continue
            records = blob
        seen = set()
        for i, record in enumerate(records):
            label = f'{filename}: record {i + 1}'
            if not isinstance(record, dict):
                errors.append(f'{label}: expected an object')
                continue
            p = record.get('properties') if geo else record
            if not isinstance(p, dict):
                errors.append(f'{label}: missing properties object')
                continue
            if re.search(r'placeholder|invented for a demo', str(p.get('note', '')), re.I) or p.get('status') == 'draft':
                errors.append(f'{label}: draft or demo data cannot be published')
            if filename != 'events.json' and p.get('category') is not None and (not isinstance(p['category'], str) or p['category'] not in categories):
                errors.append(f'{label}: unknown category {p["category"]}')
            if filename in ('places.json', 'rooms.json', 'tags.json') and not isinstance(p.get('anchor'), str):
                errors.append(f'{label}: anchor is required')
            identity = p.get('id')
            if filename in ('places.json', 'tags.json'):
                identity = p.get('anchor')
            elif filename == 'rooms.json' and p.get('kind') == 'cluster' and isinstance(p.get('name'), str):
                identity = ('cluster', json.dumps([p.get('anchor'), p.get('floor'), p['name']], sort_keys=True))
            elif filename == 'rooms.json' and p.get('room'):
                identity = ('room', json.dumps([p.get('anchor'), p.get('floor'), str(p['room'])], sort_keys=True))
            if identity is not None:
                if not isinstance(identity, (str, tuple)):
                    errors.append(f'{label}: id must be a string')
                elif identity in seen:
                    errors.append(f'{label}: duplicate record {identity}')
                else:
                    seen.add(identity)
            if geo and (record.get('type') != 'Feature' or not geometry(record.get('geometry'))):
                errors.append(f'{label}: invalid geometry or coordinates')
            if 'at' in p and not coordinate(p['at']):
                errors.append(f'{label}: invalid room coordinates')
            if filename == 'rooms.json':
                if type(p.get('floor')) is not int:
                    errors.append(f'{label}: floor must be an integer')
                if p.get('kind') not in ROOM_KINDS:
                    errors.append(f'{label}: invalid room kind')
                if 'teacher' in p and not isinstance(p['teacher'], str):
                    errors.append(f'{label}: teacher must be text')
                if p.get('kind') == 'cluster':
                    if not isinstance(p.get('name'), str) or not p['name'].strip():
                        errors.append(f'{label}: a cluster needs a name')
                    problems = cabin_errors(p.get('cabins'))
                    errors.extend(f'{label}: {e}' for e in problems)
                    if not problems:
                        for cabin in p['cabins']:
                            if not cabin.get('room'):
                                continue
                            key = ('room', json.dumps([p.get('anchor'), p.get('floor'), cabin['room']], sort_keys=True))
                            if key in seen:
                                errors.append(f'{label}: cabin {cabin["room"]} is already used on this floor')
                            seen.add(key)
            if filename == 'events.json':
                if not isinstance(p.get('title'), str) or not p['title'].strip():
                    errors.append(f'{label}: event title is required')
                if not isinstance(p.get('anchor'), str) or not p['anchor']:
                    errors.append(f'{label}: event venue anchor is required')
                if p.get('category') not in EVENT_CATEGORIES:
                    errors.append(f'{label}: invalid event category')
                if p.get('status') not in ('scheduled', 'live', 'cancelled', 'ended'):
                    errors.append(f'{label}: invalid event status')
                try:
                    start = datetime.fromisoformat(p.get('startsAt'))
                    end = datetime.fromisoformat(p.get('endsAt'))
                    if start.utcoffset() is None or end.utcoffset() is None or end <= start:
                        raise ValueError
                except (TypeError, ValueError):
                    errors.append(f'{label}: invalid event interval')
                    start = None
                if 'at' in p and not coordinate(p['at']):
                    errors.append(f'{label}: invalid event spot')
                if 'showFrom' in p and start is not None:
                    try:
                        shown = datetime.fromisoformat(p['showFrom'])
                        if shown.utcoffset() is None or not start - timedelta(days=14) <= shown <= start:
                            raise ValueError
                    except (TypeError, ValueError):
                        errors.append(f'{label}: showFrom must be within 14 days before the start')
            if 'aliases' in p and (not isinstance(p['aliases'], list) or not all(isinstance(a, str) for a in p['aliases'])):
                errors.append(f'{label}: aliases must be an array of strings')
            for field in ('entrances', 'entrance'):
                if field in p:
                    gates = [p[field]] if coordinate(p[field]) else p[field]
                    if not isinstance(gates, list) or not all(coordinate(c) for c in gates):
                        errors.append(f'{label}: invalid entrance coordinates')
            if filename == 'tags.json' and not isinstance(p.get('tags'), dict):
                errors.append(f'{label}: tags must be an object')
            if filename == 'features.json':
                stall, days = p.get('amenity') == 'stall', {}
                for field in ('since', 'until'):
                    if field not in p and not stall:
                        continue
                    try:
                        days[field] = date.fromisoformat(p.get(field))
                    except (TypeError, ValueError):
                        errors.append(f'{label}: invalid {field} date')
                if len(days) == 2 and days['until'] < days['since']:
                    errors.append(f'{label}: until is before since')
            if filename == 'construction.json':
                if not p.get('id'):
                    errors.append(f'{label}: construction id is required')
                if not p.get('anchor') and not geometry(p.get('geometry')):
                    errors.append(f'{label}: anchor or geometry is required')
                for field in ('since', 'until'):
                    if field == 'until' and not p.get(field):
                        continue
                    try:
                        date.fromisoformat(p.get(field))
                    except (TypeError, ValueError):
                        errors.append(f'{label}: invalid {field} date')
    return errors
