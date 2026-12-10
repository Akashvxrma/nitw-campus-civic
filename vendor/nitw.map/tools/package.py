"""Build dist/: only the files the published site needs, plus hosting headers.

The data is validated first. A failed build keeps the previous deployment live, so bad data never ships.
"""
import hashlib
import json
import pathlib
import re
import shutil
import sys

from tools.validate import validate

ROOT = pathlib.Path(__file__).resolve().parent.parent
DIST = ROOT / "dist"
SHIP = ["index.html", "sw.js", "manifest.webmanifest", "style.json", "js", "data", "font", "vendor/maplibre", "images", "events", "survey"]
NEVER = (".git", "backend", "tests", "tools", "docs", "node_modules", "server", ".github",
         "survey.html", "preview.html")

HEADERS = """/*
  Content-Security-Policy: default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https://map-api.sdcnitw.in; font-src 'self'; connect-src 'self' https://map-api.sdcnitw.in; worker-src 'self' blob:; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'self'
  X-Content-Type-Options: nosniff
  Referrer-Policy: strict-origin-when-cross-origin
  Permissions-Policy: geolocation=(self), camera=(), microphone=(), payment=()
  Strict-Transport-Security: max-age=31536000
/events/*
  ! Content-Security-Policy
  Content-Security-Policy: default-src 'self'; script-src 'self' https://challenges.cloudflare.com; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https://map-api.sdcnitw.in; font-src 'self'; connect-src 'self' https://map-api.sdcnitw.in; frame-src https://challenges.cloudflare.com; worker-src 'self' blob:; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'self'
  Cache-Control: no-cache
/survey/*
  ! Content-Security-Policy
  Content-Security-Policy: default-src 'self'; script-src 'self' https://accounts.google.com/gsi/client; style-src 'self' 'unsafe-inline' https://accounts.google.com/gsi/style; img-src 'self' data: blob: https://map-api.sdcnitw.in; font-src 'self'; connect-src 'self' https://map-api.sdcnitw.in https://accounts.google.com/gsi/; frame-src https://accounts.google.com/gsi/; worker-src 'self' blob:; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'self'
  Cache-Control: no-cache
  X-Robots-Tag: noindex
/js/*
  Cache-Control: no-cache
/sw.js
  Cache-Control: no-cache
/vendor/*
  Cache-Control: public, max-age=31536000, immutable
/font/*
  Cache-Control: public, max-age=31536000, immutable
/
  ! Content-Security-Policy
  Content-Security-Policy: default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https://map-api.sdcnitw.in; font-src 'self'; connect-src 'self' https://map-api.sdcnitw.in; worker-src 'self' blob:; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'self' https://map-api.sdcnitw.in
  Cache-Control: no-cache
/index.html
  ! Content-Security-Policy
  Content-Security-Policy: default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https://map-api.sdcnitw.in; font-src 'self'; connect-src 'self' https://map-api.sdcnitw.in; worker-src 'self' blob:; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'self' https://map-api.sdcnitw.in
  Cache-Control: no-cache
/data/*
  Cache-Control: public, max-age=300
"""


# Pages a visitor needs offline. The forms need the network anyway, so they are left out.
OFFLINE_SKIP = ("events/", "survey/", "_headers", "sw.js")


def stamp_worker(dist):
    """Give the service worker the list of files to keep and a version that changes when any of them does."""
    files = sorted(str(p.relative_to(dist)) for p in dist.rglob("*") if p.is_file())
    shell = [f for f in files if not f.startswith(OFFLINE_SKIP)]
    digest = hashlib.sha256()
    for name in shell:
        digest.update(name.encode() + (dist / name).read_bytes())
    worker = dist / "sw.js"
    text = worker.read_text()
    stamped = text.replace("const VERSION = 'dev';", f"const VERSION = '{digest.hexdigest()[:12]}';")
    stamped = stamped.replace("const SHELL = [];", f"const SHELL = {json.dumps(['./', *shell])};")
    if stamped.count("'dev'") or "SHELL = []" in stamped:
        sys.exit("refusing: sw.js has no VERSION or SHELL line to fill in")
    worker.write_text(stamped)


def build(data=ROOT / "data", dist=DIST):
    problems = validate(data)
    if problems:
        sys.exit("refusing: the data does not validate\n" + "\n".join(problems))
    if dist.exists():
        shutil.rmtree(dist)
    dist.mkdir()
    for item in SHIP:
        src = ROOT / item
        dst = dist / item
        if src.is_dir():
            shutil.copytree(src, dst, ignore=shutil.ignore_patterns("__pycache__", ".*"))
        else:
            dst.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(src, dst)
    (dist / "_headers").write_text(HEADERS)
    # The .map files are not shipped, so the pointers only make browsers log errors.
    for script in dist.rglob("*.mjs"):
        text = script.read_text()
        if "sourceMappingURL" in text:
            script.write_text(re.sub(r"\n//# sourceMappingURL=\S+\s*$", "\n", text))
    leaked = [p for p in dist.rglob("*") if any(part in NEVER for part in p.relative_to(dist).parts)]
    if leaked:
        sys.exit(f"refusing: {leaked[0]} must never be published")
    stamp_worker(dist)
    sums = []
    for p in sorted(x for x in dist.rglob("*") if x.is_file()):
        sums.append(f"{hashlib.sha256(p.read_bytes()).hexdigest()}  {p.relative_to(dist)}")
    (dist / "SHA256SUMS").write_text("\n".join(sums) + "\n")
    size = sum(p.stat().st_size for p in dist.rglob("*") if p.is_file())
    print(f"dist/: {len(sums)} files, {size / 1e6:.1f} MB")


if __name__ == "__main__":
    build()
