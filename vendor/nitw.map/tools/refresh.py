"""Fetch a fresh Overpass extract and report what would change.

Nothing is written to data/raw without --accept.
"""
import argparse
import json
import pathlib
import shutil
import sys
import time
import urllib.error
import urllib.parse
import urllib.request

from tools.osmdiff import diff
from tools.split import write as split_write
from tools.validate import _props, _records

# The public instances rate-limit and fall over under load, so try a few.
MIRRORS = [
    "https://overpass-api.de/api/interpreter",
    "https://overpass.kumi.systems/api/interpreter",
    "https://overpass.private.coffee/api/interpreter",
]
QUERY = """
[out:json][timeout:60];
area["name"="National Institute of Technology, Warangal"]->.campus;
(
  rel(pivot.campus);
  nwr["building"](area.campus);
  way["highway"](area.campus);
  nwr["amenity"](area.campus);
  nwr["landuse"](area.campus);
  nwr["leisure"](area.campus);
  nwr["natural"](area.campus);
  way["waterway"](area.campus);
  nwr["barrier"](area.campus);
  nwr["shop"](area.campus);
  nwr["office"](area.campus);
  node["entrance"](area.campus);
  nwr["indoor"](area.campus);
);
out geom;
"""


def _overrides(curated):
    out = {}
    for record in _records(curated.get("tags.json", [])):
        if record.get("anchor"):
            out[record["anchor"]] = record.get("tags") or {}
    return out


def report(d, curated, old=None, new=None):
    if not any(d.values()):
        return ["no changes"]

    lines = []
    if d["deleted"]:
        lines.append(f"{len(d['deleted'])} deleted")
        for fid in d["deleted"]:
            dependents = []
            for name, blob in curated.items():
                n = sum(1 for r in _records(blob) if _props(r).get("anchor") == fid)
                if n:
                    dependents.append(f"{name}: {n}")
            suffix = f"  <- orphans {', '.join(dependents)}" if dependents else ""
            lines.append(f"  {fid}{suffix}")
    if d["added"]:
        lines.append(f"{len(d['added'])} added")
        lines += [f"  {fid}" for fid in d["added"]]
    if d["moved"]:
        lines.append(f"{len(d['moved'])} moved")
        lines += [f"  {fid} moved {dist:.1f}m" for fid, dist in d["moved"]]
    if d["retagged"]:
        overrides = _overrides(curated)
        lines.append(f"{len(d['retagged'])} retagged")
        for fid, keys in d["retagged"]:
            lines.append(f"  {fid}: {', '.join(keys)}")
            mine = overrides.get(fid, {})
            for key in keys:
                if key not in mine:
                    continue
                was = (old or {}).get(fid, {}).get(key, "-")
                now = (new or {}).get(fid, {}).get(key, "-")
                lines.append(f"    ! you override {key}={mine[key]!r} "
                             f"— upstream {was!r} -> {now!r}")
    return lines


class Unreachable(Exception):
    pass


def fetch(dest, mirrors=None, attempts=2, pause=5.0, sleep=time.sleep):
    dest.mkdir(parents=True, exist_ok=True)
    trouble = []
    for url in mirrors or MIRRORS:
        host = urllib.parse.urlparse(url).hostname
        for attempt in range(1, attempts + 1):
            try:
                request = urllib.request.Request(
                    url, data=QUERY.encode(), headers={"User-Agent": "nitw-campus-map"})
                with urllib.request.urlopen(request, timeout=180) as response:
                    payload = json.load(response)
                (dest / "overpass.json").write_text(json.dumps(payload))
                return payload
            except urllib.error.HTTPError as e:
                why = f"HTTP {e.code}"
                retry = e.code in (429, 502, 503, 504)
            except (urllib.error.URLError, TimeoutError, json.JSONDecodeError) as e:
                why = str(getattr(e, "reason", e)) or e.__class__.__name__
                retry = True
            print(f"  {host}: {why}"
                  + (f", retrying in {pause:.0f}s" if retry and attempt < attempts else ""))
            trouble.append(f"{host} {why}")
            if not retry:
                break
            if attempt < attempts:
                sleep(pause)
    raise Unreachable("every Overpass mirror refused: " + "; ".join(trouble))


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--accept", action="store_true",
                        help="promote the fetched extract into data/raw")
    parser.add_argument("--incoming", default=".incoming",
                        help="scratch directory for the fetched extract")
    args = parser.parse_args(argv)

    incoming = pathlib.Path(args.incoming)
    raw = pathlib.Path("data/raw")
    curated = {p.name: json.loads(p.read_text())
               for p in pathlib.Path("data/curated").glob("*.json")}

    if not args.accept:
        print(f"fetching to {incoming}/ ...")
        try:
            payload = fetch(incoming)
        except Unreachable as e:
            print(f"\n{e}")
            print("Overpass is busy rather than broken. Wait a minute and run it again.")
            if (incoming / "overpass.json").exists():
                print(f"An earlier extract is still in {incoming}/ if you want to use that.")
            return 2
        counts = split_write(payload, incoming)
        print("fetched and split: "
              + ", ".join(f"{n.removesuffix('.json')} {c}" for n, c in counts.items()))
        print("nothing in data/raw has changed. Re-run with --accept "
              "once the report below looks right.\n")

    for name in sorted(p.name for p in raw.glob("*.json")):
        new_path = incoming / name
        if not new_path.exists():
            print(f"{name}: not in {incoming}/, skipped")
            continue
        old = json.loads((raw / name).read_text())["features"]
        new = json.loads(new_path.read_text())["features"]
        by_id = lambda fs: {f["properties"]["@id"]: f["properties"]
                            for f in fs if f.get("properties", {}).get("@id")}
        print(f"--- {name} ---")
        for line in report(diff(old, new), curated, by_id(old), by_id(new)):
            print(line)
        print()

    if args.accept:
        for new_path in sorted(incoming.glob("*.json")):
            if new_path.name == "overpass.json":
                continue
            fresh = not (raw / new_path.name).exists()
            shutil.copy2(new_path, raw / new_path.name)
            print(f"accepted {new_path.name}" + (" (new file)" if fresh else ""))
        print("\nnow run: python3 -m tools.validate")
    return 0


if __name__ == "__main__":
    sys.exit(main())
