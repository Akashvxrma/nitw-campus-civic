"""Compare two OSM extracts by feature id."""
import math

EARTH_R = 6371000.0


def _walk(coords, out):
    if coords and isinstance(coords[0], (int, float)):
        out.append(coords)
        return
    for part in coords:
        _walk(part, out)


def centroid(feature):
    points = []
    _walk(feature["geometry"]["coordinates"], points)
    return (sum(p[0] for p in points) / len(points),
            sum(p[1] for p in points) / len(points))


def metres(a, b):
    lon1, lat1 = math.radians(a[0]), math.radians(a[1])
    lon2, lat2 = math.radians(b[0]), math.radians(b[1])
    h = (math.sin((lat2 - lat1) / 2) ** 2
         + math.cos(lat1) * math.cos(lat2) * math.sin((lon2 - lon1) / 2) ** 2)
    return 2 * EARTH_R * math.asin(math.sqrt(h))


def _by_id(features):
    return {f["properties"]["@id"]: f
            for f in features if f.get("properties", {}).get("@id")}


def diff(old, new, move_threshold_m=1.0):
    a, b = _by_id(old), _by_id(new)
    result = {"added": sorted(b.keys() - a.keys()),
              "deleted": sorted(a.keys() - b.keys()),
              "moved": [], "retagged": []}

    for fid in sorted(a.keys() & b.keys()):
        moved = metres(centroid(a[fid]), centroid(b[fid]))
        if moved > move_threshold_m:
            result["moved"].append((fid, moved))

        pa = {k: v for k, v in a[fid]["properties"].items() if k != "@id"}
        pb = {k: v for k, v in b[fid]["properties"].items() if k != "@id"}
        changed = sorted(k for k in pa.keys() | pb.keys() if pa.get(k) != pb.get(k))
        if changed:
            result["retagged"].append((fid, changed))

    return result
