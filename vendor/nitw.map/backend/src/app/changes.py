"""Survey change lists: which record each change is about, and applying them to the curated files."""
import json

FILES = ('places.json', 'rooms.json', 'paths.json', 'features.json', 'construction.json', 'tags.json')
GEO = ('paths.json', 'features.json')


def props(file, record):
    return record.get('properties') if file in GEO else record


def records(file, blob):
    return blob['features'] if file in GEO else blob


def empty(file):
    return {'type': 'FeatureCollection', 'features': []} if file in GEO else []


# The same identities tools/schema.py uses to spot duplicates.
def identity(file, record):
    p = props(file, record) if isinstance(record, dict) else None
    if not isinstance(p, dict):
        return None
    if file in ('places.json', 'tags.json'):
        return p.get('anchor')
    if file == 'rooms.json':
        if p.get('kind') == 'cluster' and isinstance(p.get('name'), str):
            return ('cluster', p.get('anchor'), p.get('floor'), p['name'])
        if p.get('room'):
            return ('room', p.get('anchor'), p.get('floor'), str(p['room']))
        return None
    return p.get('id')


# Fields the survey form doesn't know about (a place's photo, its search rank) survive an edit.
def merge(file, old, new):
    if file in GEO:
        return {**old, **new, 'properties': {**(old.get('properties') or {}), **new['properties']}}
    return {**old, **new}


def apply(curated, changes):
    """Apply changes in order to curated {file: parsed blob}; returns the op each one turned out to be."""
    done = []
    for change in changes:
        file, record = change['file'], change['record']
        blob = curated.setdefault(file, empty(file))
        rows = records(file, blob)
        key = identity(file, record)
        at = next((i for i, row in enumerate(rows) if key is not None and identity(file, row) == key), None)
        if at is None:
            rows.append(record)
            done.append('add')
        else:
            rows[at] = merge(file, rows[at], record)
            done.append('edit')
    return done


def dump(blob, before=None):
    """Formatted like the files in data/curated, keeping whether the file ended in a newline."""
    text = json.dumps(blob, ensure_ascii=False, indent=1)
    return text + '\n' if before is None or before.endswith('\n') else text


def label(file, record, names):
    p = props(file, record) or {}
    building = names.get(p.get('anchor')) or p.get('anchor') or ''
    if file == 'rooms.json':
        if p.get('kind') == 'cluster':
            return f'{p.get("name")}, {building}'
        if p.get('name'):
            return str(p['name'])
        if p.get('room'):
            return f'{p["room"]}, {building}'
        return f'{p.get("kind") or "room"} in {building}'
    if file == 'places.json':
        return building
    if file == 'tags.json':
        return f'{building} tags'
    if file == 'construction.json':
        return f'works at {building}'
    if file == 'features.json':
        return str(p.get('name') or str(p.get('amenity') or 'feature').replace('_', ' '))
    return str(p.get('name') or p.get('highway') or 'path')


def point(file, record):
    """A spot to open the map at, when the record has one of its own."""
    p = props(file, record) or {}
    if isinstance(p.get('at'), list):
        return p['at']
    geometry = record.get('geometry') if file in GEO else None
    coords = geometry.get('coordinates') if isinstance(geometry, dict) else None
    while isinstance(coords, list) and coords and isinstance(coords[0], list):
        coords = coords[0]
    return coords if isinstance(coords, list) and len(coords) == 2 else None
