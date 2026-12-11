#!/usr/bin/env node
// Writes reproducible starter .glb landmarks + manifest.json into public/models/campus/ from nitw.map's own
// footprints. Run: node apps/web/scripts/generate-landmark-glbs.mjs. A photo-textured Blender export can
// replace any .glb later: keep the origin at the footprint centroid (+Y up, -Z north, metres).
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import process from 'node:process';
import { ShapeUtils, Vector2 } from 'three';
import { LEVEL_M } from '../../../packages/shared/src/constants.ts';
import { landmarkManifestSchema } from '../../../packages/shared/src/landmark-schemas.ts';
import { centroid } from '../../../vendor/nitw.map/js/geo.js';
import { writeGlb } from './glb-writer.mjs';

const ROOT = resolve(import.meta.dirname, '../../..');
const OUT = resolve(import.meta.dirname, '../public/models/campus');
const read = (path) => JSON.parse(readFileSync(resolve(ROOT, path), 'utf8'));
const LANDMARKS = [
  { osmId: 'way/360995818', name: 'New Academic Building (NAB)', file: 'new-academic-building' },
  { osmId: 'way/1454581920', name: 'Dr. B.R. Ambedkar Learning Center', file: 'ambedkar-learning-center' },
  { osmId: 'relation/3169451', name: 'Ramappa Hostel', file: 'ramappa-hostel' },
  { osmId: 'way/297170785', name: 'Administrative Building', file: 'administrative-building' },
];
const MATERIALS = {
  plinth: { color: '#5A4E42', metallic: 0, roughness: 0.95 },
  facade: { color: '#C9B79C', metallic: 0, roughness: 0.85 },
  glazing: { color: '#2E4A5C', metallic: 0.3, roughness: 0.25 },
  pilasters: { color: '#E6DAC6', metallic: 0, roughness: 0.8 },
  parapet: { color: '#B5A488', metallic: 0, roughness: 0.9 },
  roof: { color: '#8A8D91', metallic: 0, roughness: 0.95 },
  rooftop: { color: '#6F7378', metallic: 0.1, roughness: 0.7 },
};
const PARAPET_M = 0.9;
const PLINTH_M = 0.6;

// Same Web Mercator maths as maplibre-gl's MercatorCoordinate, so placement matches the runtime exactly.
const EARTH_RADIUS = 6371008.8;
const mercX = (lng) => (180 + lng) / 360;
const mercY = (lat) => (180 - (180 / Math.PI) * Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360))) / 360;
const metreUnits = (lat) => 1 / (2 * Math.PI * EARTH_RADIUS * Math.cos((lat * Math.PI) / 180));

/** Footprint rings in local metres around the centroid: [x east, z south]. */
function localRings(geometry, [cLng, cLat]) {
  const s = metreUnits(cLat);
  const polygon = geometry.type === 'Polygon' ? geometry.coordinates : geometry.coordinates[0];
  return polygon.map((ring) => ring.slice(0, -1).map(([lng, lat]) => [(mercX(lng) - mercX(cLng)) / s, (mercY(lat) - mercY(cLat)) / s]));
}

const insideRing = ([x, z], ring) =>
  ring.reduce((inside, [xi, zi], i) => {
    const [xj, zj] = ring[(i + ring.length - 1) % ring.length];
    return zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi ? !inside : inside;
  }, false);
const solid = (p, [outer, ...holes]) => insideRing(p, outer) && !holes.some((h) => insideRing(p, h));

function part(name) {
  return { name, positions: [], normals: [], indices: [], material: MATERIALS[name] };
}
function quad(p, corners, normal) {
  const base = p.positions.length / 3;
  for (const c of corners) {
    p.positions.push(...c);
    p.normals.push(...normal);
  }
  p.indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
}
/** Outward-facing wall band between two heights along every edge of every ring. */
function walls(p, rings, from, to, minEdge = 0) {
  for (const ring of rings) {
    ring.forEach(([ax, az], i) => {
      const [bx, bz] = ring[(i + 1) % ring.length];
      const len = Math.hypot(bx - ax, bz - az);
      if (len < 1e-6 || len < minEdge) return;
      let n = [-(bz - az) / len, 0, (bx - ax) / len];
      const probe = [(ax + bx) / 2 + n[0] * 0.05, (az + bz) / 2 + n[2] * 0.05];
      const out = !solid(probe, rings);
      if (!out) n = n.map((v) => -v || 0);
      const [a0, b0, b1, a1] = [[ax, from, az], [bx, from, bz], [bx, to, bz], [ax, to, az]];
      quad(p, out ? [a0, b0, b1, a1] : [b0, a0, a1, b1], n);
    });
  }
}
function cap(p, rings, y) {
  const [outer, ...holes] = rings.map((r) => r.map(([x, z]) => new Vector2(x, z)));
  const flat = [outer, ...holes].flat();
  const base = p.positions.length / 3;
  for (const v of flat) {
    p.positions.push(v.x, y, v.y);
    p.normals.push(0, 1, 0);
  }
  for (const [a, b, c] of ShapeUtils.triangulateShape(outer, holes)) {
    const up = (flat[b].y - flat[a].y) * (flat[c].x - flat[a].x) - (flat[b].x - flat[a].x) * (flat[c].y - flat[a].y) > 0;
    p.indices.push(base + a, ...(up ? [base + b, base + c] : [base + c, base + b]));
  }
}
function box(p, [x, z], half, from, to) {
  const r = [[x - half, z - half], [x + half, z - half], [x + half, z + half], [x - half, z + half]];
  walls(p, [r], from, to);
  cap(p, [r], to);
}

function model(rings, levels) {
  const parts = Object.fromEntries(Object.keys(MATERIALS).map((name) => [name, part(name)]));
  const height = levels * LEVEL_M;
  walls(parts.plinth, rings, 0, PLINTH_M);
  for (let k = 0; k < levels; k++) {
    const y = k * LEVEL_M;
    walls(parts.facade, rings, k === 0 ? PLINTH_M : y, y + 1, 0);
    walls(parts.glazing, rings, y + 1, y + 2.4, 2.5); // Narrow returns stay solid wall.
    walls(parts.facade, rings, y + 2.4, y + LEVEL_M, 0);
  }
  walls(parts.parapet, rings, height, height + PARAPET_M);
  cap(parts.roof, rings, height);
  for (const vertex of rings[0]) box(parts.pilasters, vertex, 0.35, 0, height + PARAPET_M);
  if (levels >= 3 && solid([0, 0], rings)) box(parts.rooftop, [0, 0], 2.6, height, height + 2.8);
  return Object.values(parts).filter((p) => p.indices.length);
}

const buildings = read('vendor/nitw.map/data/raw/buildings.json').features;
const overrides = read('packages/shared/data/asset_display_overrides.json');
mkdirSync(OUT, { recursive: true });
const landmarks = LANDMARKS.map(({ osmId, name, file }) => {
  const feature = buildings.find((f) => f.properties['@id'] === osmId);
  if (!feature) throw new Error(`${osmId} is not in nitw.map's buildings`);
  const tags = { ...feature.properties, ...overrides.find((o) => o.anchor === osmId)?.tags };
  const levels = Math.max(1, Number.parseInt(tags['building:levels'] ?? '', 10) || 1);
  const glb = writeGlb(name, model(localRings(feature.geometry, centroid(feature.geometry)), levels));
  writeFileSync(resolve(OUT, `${file}.glb`), glb);
  process.stdout.write(`${file}.glb  ${levels} levels  ${glb.length} bytes\n`);
  return { osmId, name, modelUrl: `/models/campus/${file}.glb`, bearingDeg: 0, scale: 1, groundOffsetM: 0, levels };
});
const manifest = landmarkManifestSchema.parse({ version: 1, landmarks });
writeFileSync(resolve(OUT, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`);
