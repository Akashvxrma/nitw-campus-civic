# Contributing

Thanks for helping with the campus map. It is maintained by the Software
Development Club at NIT Warangal.

## Fixing something on the map itself

**If a building has the wrong name, or a path or door is missing, the fix belongs
in OpenStreetMap, not in this repository.** The map reads OpenStreetMap data, so
a correction there reaches every map that uses it, not only ours.

1. Edit it at https://www.openstreetmap.org using the iD editor.
2. Tell us by opening an issue, so we know to pull fresh data.

Things that are not in OpenStreetMap, such as room numbers, floors and building
entrances we surveyed on foot, live in `data/curated/`.

## Running it

```sh
python3 -m http.server 8765 --bind 127.0.0.1
```

Then open http://localhost:8765/index.html

Do not open `index.html` as a file. The browser blocks the data files when you do.

`--bind 127.0.0.1` keeps the server off your network. Without it, everything in
the folder is shared with anyone nearby, `.git` included.

## Tests

```sh
npm install                          # once
npm test                             # module and browser tests
python3 -m pytest tests/             # the Python tooling
python3 -m tools.validate            # curated records still resolve
```

Browser tests drive a real Chromium. They look for `/usr/bin/chromium-browser`;
set `CHROMIUM_PATH` if yours is elsewhere.

Run `npm test`, not `node --test <dir>`. Given a directory, Node runs nothing and
still reports success.

## How changes flow

- Branch off `main`, one branch per change: `feature/<name>` or `fix/<name>`.
- Open a pull request into `main`. The tests run on it and must pass.
- Branches pushed to this repository get their own preview link from Cloudflare
  Pages, so a change can be tried on a phone before it is merged.
- `main` is live: a merge goes out to map.sdcnitw.in within a minute or two, so
  keep it working at all times.

## Writing code here

- **No build step.** ES modules load straight in the browser. Nothing is compiled,
  bundled or transpiled, and that is deliberate.
- **No frameworks or new dependencies** without discussing it first. The map loads
  on phones on mobile data.
- **Comments explain why, not what**, and only where the reason is not obvious.
- **Commit messages are short and lowercase**, saying what changed:
  `stop one-way roads passing for dead ends`. No trailers.
- **Add a test with a bug fix.** It should fail before your fix and pass after.

## Data rules

- **`data/raw/` is never edited by hand.** It is an OpenStreetMap extract, written
  only by `python3 -m tools.refresh --accept`.
- **Curated records point at an OpenStreetMap id** and carry no coordinates, so a
  building being redrawn upstream cannot strand them.
- **Real data or no data.** An unsurveyed building shows no category rather than a
  guess. Invented sample data belongs in `tests/fixtures/`.

## Reporting problems

Open an issue. For a security problem, see [SECURITY.md](SECURITY.md) instead.
