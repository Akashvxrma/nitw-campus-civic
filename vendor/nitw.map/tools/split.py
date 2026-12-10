"""Turn an Overpass extract into the four GeoJSON files data/raw expects.

Overpass hands back one flat list of nodes, ways and relations. The map wants
them sorted into boundary, buildings, roads and amenities, with relations
assembled into real polygons.
"""
import json
import pathlib

AREA_TAGS = ("building", "leisure", "landuse", "natural", "amenity", "waterway")


def _feature(kind, element, geometry):
    return {
        "type": "Feature",
        "properties": {"@id": f"{kind}/{element['id']}", **element.get("tags", {})},
        "geometry": geometry,
    }


def _coords(geometry):
    return [[round(p["lon"], 7), round(p["lat"], 7)] for p in geometry]


def _closed(ring):
    return len(ring) >= 4 and ring[0] == ring[-1]


# Relation members arrive as loose ways in no particular order or direction,
# so they have to be walked end to end before they mean anything.
def _rings(members):
    parts = [_coords(m["geometry"]) for m in members if m.get("geometry")]
    parts = [p for p in parts if len(p) >= 2]
    rings = []
    while parts:
        ring = parts.pop(0)
        joined = True
        while joined and not _closed(ring):
            joined = False
            for i, part in enumerate(parts):
                if ring[-1] == part[0]:
                    ring += part[1:]
                elif ring[-1] == part[-1]:
                    ring += part[::-1][1:]
                elif ring[0] == part[-1]:
                    ring = part[:-1] + ring
                elif ring[0] == part[0]:
                    ring = part[::-1][:-1] + ring
                else:
                    continue
                parts.pop(i)
                joined = True
                break
        if _closed(ring):
            rings.append(ring)
    return rings


def _polygon(element):
    outer = _rings([m for m in element.get("members", []) if m.get("role") != "inner"])
    inner = _rings([m for m in element.get("members", []) if m.get("role") == "inner"])
    if not outer:
        return None
    if len(outer) == 1:
        return {"type": "Polygon", "coordinates": [outer[0], *inner]}
    return {"type": "MultiPolygon", "coordinates": [[ring] for ring in outer]}


def _is_boundary(tags):
    return tags.get("amenity") == "university" and "barrier" in tags


def split(payload):
    out = {"boarder.json": [], "buildings.json": [], "roads.json": [],
           "amenities.json": [], "entrances.json": [], "indoor.json": []}

    for element in payload.get("elements", []):
        kind, tags = element["type"], element.get("tags", {})

        if kind == "node":
            if "lon" not in element:
                continue
            target = "entrances.json" if "entrance" in tags else "amenities.json"
            out[target].append(_feature(
                kind, element,
                {"type": "Point", "coordinates": [round(element["lon"], 7),
                                                  round(element["lat"], 7)]}))
            continue

        if kind == "way":
            line = _coords(element.get("geometry") or [])
            if len(line) < 2:
                continue
            # a corridor tagged highway=corridor is routable, so it stays a road;
            # only indoor features the router cannot use go to indoor.json
            if "indoor" in tags and "highway" not in tags:
                geometry = ({"type": "Polygon", "coordinates": [line]} if _closed(line)
                            else {"type": "LineString", "coordinates": line})
                out["indoor.json"].append(_feature(kind, element, geometry))
                continue
            if "highway" in tags:
                out["roads.json"].append(_feature(kind, element,
                                                  {"type": "LineString", "coordinates": line}))
            elif _closed(line) and any(t in tags for t in AREA_TAGS):
                target = "boarder.json" if _is_boundary(tags) else "buildings.json"
                out[target].append(_feature(kind, element,
                                            {"type": "Polygon", "coordinates": [line]}))
            continue

        if kind == "relation":
            geometry = _polygon(element)
            if not geometry:
                continue
            if "indoor" in tags:
                out["indoor.json"].append(_feature(kind, element, geometry))
                continue
            target = "boarder.json" if _is_boundary(tags) else "buildings.json"
            out[target].append(_feature(kind, element, geometry))

    return {name: {"type": "FeatureCollection", "features": features}
            for name, features in out.items()}


def write(payload, dest):
    dest = pathlib.Path(dest)
    dest.mkdir(parents=True, exist_ok=True)
    counts = {}
    for name, collection in split(payload).items():
        (dest / name).write_text(json.dumps(collection))
        counts[name] = len(collection["features"])
    return counts
