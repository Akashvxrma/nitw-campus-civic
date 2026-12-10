// Regenerates data/zones.json: node packages/shared/tools/build-zones.mjs
// Zones are painted as rectangles (later ones win), then clipped to boarder.json, so they
// tile the campus with no gaps or overlaps. Units: 1 = 0.00001 deg from ORIGIN, y downwards.
import { readFileSync, writeFileSync } from 'node:fs';
import { URL } from 'node:url';
import { ZONE_DEFINITIONS, ZONE_RECTS } from './zone-layout.mjs';
import { dissolve } from './dissolve.mjs';

const ORIGIN = [79.5255, 17.9895];
const SCALE = 100000;
const toGrid = ([lng, lat]) => [(lng - ORIGIN[0]) * SCALE, (ORIGIN[1] - lat) * SCALE];
const toLngLat = ([x, y]) => [+(ORIGIN[0] + x / SCALE).toFixed(7), +(ORIGIN[1] - y / SCALE).toFixed(7)];

const border = JSON.parse(
  readFileSync(new URL('../../../vendor/nitw.map/data/raw/boarder.json', import.meta.url), 'utf8'),
);
const ring = border.features[0].geometry.coordinates[0].slice(0, -1).map(toGrid);

/** Sutherland-Hodgman against one side of a cell: keep points where sign * (p[axis] - value) >= 0. */
function clipSide(points, axis, value, sign) {
  const inside = (p) => sign * (p[axis] - value) >= 0;
  return points.flatMap((p, i) => {
    const q = points[(i + 1) % points.length];
    const out = inside(p) ? [p] : [];
    if (inside(p) !== inside(q)) {
      const t = (value - p[axis]) / (q[axis] - p[axis]);
      const cut = [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t];
      cut[axis] = value;
      out.push(cut);
    }
    return out;
  });
}

const sorted = (axis) => [...new Set(ZONE_RECTS.flatMap((r) => [r[axis], r[axis + 2]]))].sort((a, b) => a - b);
const xs = sorted(1);
const ys = sorted(2);
const cells = new Map();
for (let i = 1; i < xs.length; i++) {
  for (let j = 1; j < ys.length; j++) {
    const [x0, x1, y0, y1] = [xs[i - 1], xs[i], ys[j - 1], ys[j]];
    const owner = ZONE_RECTS.findLast(([, a, b, c, d]) => a <= x0 && c >= x1 && b <= y0 && d >= y1);
    if (!owner) continue;
    let piece = ring;
    for (const [axis, value, sign] of [[0, x0, 1], [0, x1, -1], [1, y0, 1], [1, y1, -1]]) {
      piece = clipSide(piece, axis, value, sign);
    }
    if (piece.length < 3) continue;
    if (!cells.has(owner[0])) cells.set(owner[0], []);
    cells.get(owner[0]).push(piece);
  }
}

const features = ZONE_DEFINITIONS.map((properties) => ({
  type: 'Feature',
  properties,
  geometry: {
    type: 'MultiPolygon',
    coordinates: dissolve(cells.get(properties.code) ?? []).map((polygon) =>
      polygon.map((r) => [...r, r[0]].map(toLngLat)),
    ),
  },
}));

const body = features.map((f) => JSON.stringify(f)).join(',\n');
writeFileSync(
  new URL('../data/zones.json', import.meta.url),
  `{"type":"FeatureCollection","features":[\n${body}\n]}\n`,
);
