# NIT Warangal campus map

An interactive map of the NITW campus. It reads OpenStreetMap data straight in
the browser with MapLibre GL JS, so there is no tile server, no backend and no
build step. Walking, cycling and driving routes are worked out client side.

Live at **[map.sdcnitw.in](https://map.sdcnitw.in)**. Made by the Software
Development Club, NIT Warangal.

## Run it

```
python3 -m http.server 8765
```

Then open <http://localhost:8765/index.html>. That is the whole deployment
story. Copy these files onto any static host and it works.

Don't open `index.html` with `file://`. The GeoJSON fetches fail under CORS.

## What is where

```
index.html            the map page: markup and styles only
js/                   ES modules, loaded straight by the browser
  main.js               wiring
  data.js               loads every data file exactly once
  categories.js         category colouring and the filter list
  categorise.js         derives a category from OSM tags
  construction.js       "under construction" overlay
  graph.js              routing graph, walk/cycle/drive profiles
  route.js              A* search
  navigation.js         pins, directions panel, live position
  search.js             the place index
  geo.js                distances, centroids, entrances
  ui.js                 dock, sheets, popup, detail panel
style.json            MapLibre style. Opens in Maputnik.
data/raw/             approved OSM extract. Never hand-edit.
data/curated/         hand-surveyed data.
data/categories.json  the 14 categories and their colours
tools/                Python: refresh, diff, validate
font/                 self-hosted map glyphs and UI webfont
```

`survey/` is the online survey page (map.sdcnitw.in/survey/). Club members save records on the
map and send them for review after signing in with a college Google account on the surveyor list; reviewers approve them into a commit on `main` from the
review page (see `backend/README.md`). `survey.html` is the maintainers' private copy of the tool,
gitignored on purpose.

## Tests

```
npm install                          # once
npm test                             # browser + module tests
python3 -m pytest tests/             # tooling tests
pip install -r requirements-dev.txt  # if pytest is missing
```

Run `npm test`, not `node --test <dir>`. Give Node a directory and it treats it
as a file, runs nothing, and still exits 0. That one wasted an afternoon. Bare
`node --test` finds the files properly. The script also passes
`--test-concurrency=1` because every browser test binds port 8765.

Browser tests drive real Chromium at `/usr/bin/chromium-browser`. Set
`CHROMIUM_PATH` if yours lives somewhere else.

## Refreshing the OSM data

A re-extract is a pull we review, never a silent overwrite:

```
python3 -m tools.refresh            # fetch, compare, report, change nothing
python3 -m tools.refresh --accept   # promote into data/raw/
python3 -m tools.validate           # check curated records still resolve
```

The report lists whatever was added, deleted, moved or retagged. It also warns
which curated records a deletion would orphan, before you accept anything.

## Rules we stick to

- No build step and no backend. Routing, search and categories all run in the
  browser. Live shuttle tracking is the only thing that will ever need a server,
  and it stays a separate feed so an outage can't take the map down with it.
- `data/raw/` is never hand-edited. Only `tools/refresh.py --accept` writes there.
- Curated records anchor by OSM `@id` and store no coordinates, so they survive
  buildings being redrawn upstream. `curated/features.json` is the exception,
  since it covers things that aren't in OSM at all.
- Real data or no data. Nothing is made up. An unsurveyed building shows no
  category instead of a guess, and the empty states are designed properly,
  because empty is still the normal case here.
- MapLibre is pinned to an exact version. Never `@latest`.
- Fonts are self-hosted. A public glyph CDN quietly killed every label on this
  map once already.
- `#5BC8FF` is only for live data (shuttle, sensors) and nothing else. It's the
  only cool saturated colour in the palette, so anything moving in it stands out.

## Search

- Department initials and curated `aliases` both match, and so do typos of one
  character or one swapped pair.
- A query can name a room and its building together. Room numbers and full
  email addresses only match exactly.
- Rooms show up before their name is surveyed. Demo rooms live in
  `tests/fixtures/`, never in public data.
- Results filter by All, Places or Rooms. Arrow keys move through them, Enter
  opens one, Escape goes back to where you were.
- Rooms keep their floor in search, in the detail panel and on route labels,
  and have their own Directions button. The route itself still ends at the
  building's surveyed entrance.

## Routing

- Routes follow one-way tags for vehicles, and daytime access is read in
  Asia/Kolkata time.
- Bikes use roads and cycleways. A footpath, sidewalk or corridor needs an
  explicit `bicycle=yes`, `designated` or `permissive`. A missing tag is not
  permission to ride through a building.
- The best entrance is the one with the shortest whole journey. If a vehicle
  can't reach the destination, the ride plus the walk decides where to leave
  it. Mapped parking wins when it costs at most a minute more. Anywhere else is
  labelled as the end of the road, not as a parking spot.
- Dotted lines are approaches nobody has surveyed yet. They still count towards
  the trip time.
- A bad GPS fix never moves a route.

## Location

Tracking starts when you press locate, or by itself if you have allowed it
before. The map recentres once after a good fix. Right-click, or press and hold
on a touch screen, to drop a point and use it as a start or a destination.

## Before publishing

`python3 -m tools.validate` checks record shapes, coordinates, duplicates,
placeholder data, anchors and freshness. If a file fails to load, the page says
so and offers a retry.

## Privacy

No accounts, no cookies, no analytics, nothing tracked. If you press the locate
button, your position is used to draw your dot and work out a route, and it
never leaves your browser.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) for how to run it, how changes flow and
where map corrections belong. Report security problems privately, as described
in [SECURITY.md](SECURITY.md).

## Licence and credits

Code is MIT, see [LICENSE](LICENSE). Map data © OpenStreetMap contributors,
[ODbL](https://www.openstreetmap.org/copyright). Barlow Semi Condensed uses the
SIL Open Font License. MapLibre GL JS 6.7.0 is self-hosted in `vendor/maplibre/`
with its own licence.
