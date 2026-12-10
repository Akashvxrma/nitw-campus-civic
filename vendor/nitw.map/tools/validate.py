"""Check curated records against the approved raw baseline."""
import json
import math
import pathlib
import sys
from datetime import date

# Relative, so backend/sync_shared.py can copy this file into the Worker unchanged.
from .osmdiff import centroid, metres
from .schema import validate_shapes

CURATED_FILES = ["places.json", "paths.json", "features.json", "rooms.json",
                 "construction.json", "tags.json"]


def _records(blob):
    if isinstance(blob, dict) and blob.get("type") == "FeatureCollection":
        return blob["features"]
    return blob if isinstance(blob, list) else []


def _props(record):
    return record.get("properties", record)


def orphan_anchors(curated, raw_ids):
    missing = []
    for name, blob in curated.items():
        for record in _records(blob):
            anchor = _props(record).get("anchor")
            if anchor and anchor not in raw_ids:
                missing.append((name, anchor))
    return missing


# Construction is the only curated data whose correctness decays on its own,
# so age is treated as a defect rather than left for someone to remember.
def stale_construction(records, today=None):
    now = date.fromisoformat(today) if today else date.today()
    out = []
    for record in records:
        since = record.get("since")
        until = record.get("until")
        if until:
            overdue = (now - date.fromisoformat(until)).days
            if overdue > 0:
                out.append((record["id"], f"{overdue} days past until date"))
        elif since:
            age = (now - date.fromisoformat(since)).days
            if age > 180:
                out.append((record["id"], f"no until date and {age} days old"))
    return out


# A tag override only earns its place while OSM still disagrees. Once upstream
# is fixed the override silently shadows it, so agreement is reported as a defect.
def settled_overrides(records, raw_by_id):
    out = []
    for record in records:
        feature = raw_by_id.get(record.get("anchor"))
        if not feature:
            continue
        props = feature["properties"]
        agreed = [key for key, value in (record.get("tags") or {}).items()
                  if props.get(key) == value or (value is None and key not in props)]
        if agreed:
            out.append((record["anchor"], agreed))
    return out


# The router matches coordinates exactly, so a curated path whose ends miss the
# network by a centimetre draws perfectly and never routes. Nothing else notices.
def _key(coord):
    return f"{coord[0]:.7f},{coord[1]:.7f}"


def _lines(geometry):
    kind = geometry.get("type")
    if kind == "LineString":
        return [geometry["coordinates"]]
    if kind == "MultiLineString":
        return geometry["coordinates"]
    return []


# Must match STITCH_M in js/graph.js. If these drift, validate starts lying.
STITCH_M = 12.0


def _segment_distance(p, a, b):
    scale = math.cos(math.radians(a[1]))
    px, py = (p[0] - a[0]) * scale, p[1] - a[1]
    bx, by = (b[0] - a[0]) * scale, b[1] - a[1]
    length = bx * bx + by * by
    t = 0.0 if length == 0 else max(0.0, min(1.0, (px * bx + py * by) / length))
    return metres(p, (a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t))


def path_islands(curated_paths, raw_features, reach=STITCH_M):
    features = _records(curated_paths)
    if isinstance(features, dict):
        features = features.get("features", [])

    def segments_of(collection):
        out = []
        for f in collection:
            for line in _lines(f.get("geometry") or {}):
                out += [(line[i - 1], line[i]) for i in range(1, len(line))]
        return out

    raw_segments = segments_of(raw_features)

    out = []
    for i, f in enumerate(features):
        ends = []
        for line in _lines(f.get("geometry") or {}):
            if len(line) >= 2:
                ends += [line[0], line[-1]]
        if not ends:
            continue
        others = raw_segments + segments_of(
            [g for j, g in enumerate(features) if j != i])
        near = [min((_segment_distance(e, a, b) for a, b in others), default=1e9)
                for e in ends]
        if min(near) > reach:
            kind = f.get("properties", {}).get("highway", "path")
            out.append((i, kind, min(near)))
    return out


def upstream_duplicates(curated_features, raw_features, radius_m=15.0):
    hits = []
    for mine in curated_features:
        amenity = _props(mine).get("amenity")
        if not amenity:
            continue
        here = centroid(mine)
        for theirs in raw_features:
            if theirs["properties"].get("amenity") != amenity:
                continue
            if metres(here, centroid(theirs)) <= radius_m:
                hits.append((_props(mine)["id"], theirs["properties"]["@id"]))
    return hits


# A curated file that does not parse takes the whole map down with a browser
# error that names no file, so it is worth catching here first.
def _load(path):
    text = path.read_text()
    try:
        return json.loads(text), None
    except json.JSONDecodeError as e:
        hint = ""
        if text.count("]\n[") or e.msg.startswith("Extra data"):
            hint = " — looks like an export was pasted after the existing array instead of replacing it"
        return None, f"{path.name}: not valid JSON at line {e.lineno}{hint}"


def validate(data_dir):
    root = pathlib.Path(data_dir)
    raw, curated, broken = {}, {}, []
    for group, into in (("raw", raw), ("curated", curated)):
        for p in sorted((root / group).glob("*.json")):
            value, problem = _load(p)
            if problem:
                broken.append(problem)
            else:
                into[p.name] = value
    if broken:
        return broken

    category_path = root / 'categories.json'
    categories = json.loads(category_path.read_text()) if category_path.exists() else {}
    return validate_data(raw, curated, categories)


def validate_data(raw, curated, categories, today=None):
    broken = validate_shapes(curated, categories)
    if broken:
        return broken

    raw_ids = {f["properties"]["@id"]
               for blob in raw.values() for f in blob["features"]
               if f.get("properties", {}).get("@id")}
    raw_all = [f for blob in raw.values() for f in blob["features"]]
    raw_by_id = {f["properties"]["@id"]: f for f in raw_all
                 if f.get("properties", {}).get("@id")}

    problems = [f"{name}: anchor {anchor} does not resolve in data/raw"
                for name, anchor in orphan_anchors(curated, raw_ids)]

    mine = _records(curated.get("features.json", {"type": "FeatureCollection", "features": []}))
    problems += [f"features.json: {cid} duplicates {rid} now in data/raw — retire it"
                 for cid, rid in upstream_duplicates(mine, raw_all)]

    paths_blob = curated.get("paths.json", {"type": "FeatureCollection", "features": []})
    problems += [f"paths.json: feature {i} ({kind}) is {away:.0f}m from the nearest way at "
                 f"its closest end, past the {STITCH_M:.0f}m the router will bridge — "
                 f"it will draw but never route"
                 for i, kind, away in path_islands(paths_blob, raw_all)]

    problems += [f"tags.json: {anchor} now matches OSM on {', '.join(keys)} — retire the override"
                 for anchor, keys in settled_overrides(curated.get("tags.json", []), raw_by_id)]

    problems += [f"construction.json: {cid} is {why} — walk past and check"
                 for cid, why in stale_construction(curated.get("construction.json", []), today)]
    return problems


if __name__ == "__main__":
    found = validate("data")
    for line in found:
        print(line)
    sys.exit(1 if found else 0)
