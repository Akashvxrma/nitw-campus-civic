import { lines, metres, nearestOnSegment } from './geo.js';

// Campus is private land, so access=private says nothing useful here. What does
// mean something is the per-mode tag a surveyor puts on a way.
const BARRED = new Set(['no', 'private', 'dismount']);
const DRIVABLE = new Set(['residential', 'unclassified', 'service', 'tertiary', 'secondary']);

const CYCLABLE = new Set([...DRIVABLE, 'living_street', 'cycleway', 'track']);
const BICYCLE_ACCESS = new Set(['yes', 'designated', 'permissive']);

// A missing restriction does not make a sidewalk or a building corridor a
// surveyed bike route. Shared pedestrian ways need explicit bicycle access.
const canCycle = p => !BARRED.has(p.bicycle) && (BICYCLE_ACCESS.has(p.bicycle)
  || p.indoor !== 'yes' && CYCLABLE.has(p.highway));

const PROFILES = {
  walk: p => !BARRED.has(p.foot),
  cycle: canCycle,
  drive: p => !BARRED.has(p.motor_vehicle) && DRIVABLE.has(p.highway)
};

export { metres };

export const key = coord => `${coord[0].toFixed(7)},${coord[1].toFixed(7)}`;


const passable = (access, hour) => {
  if (access === 'restricted' || access === 'permit') return false;
  if (access === 'daytime') return hour >= 6 && hour < 21;
  return true;
};

export const STITCH_M = 12;
const FRAGMENT = 6;
const LARGE_NETWORK = 50;
export const campusHour = (date = new Date()) => Number(new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Kolkata', hour: '2-digit', hourCycle: 'h23'
}).format(date));

function direction(p, profile) {
  if (profile === 'walk' || !profile) return 0;
  const value = p[`oneway:${profile === 'cycle' ? 'bicycle' : 'motor_vehicle'}`]
    ?? p.oneway ?? (p.junction === 'roundabout' ? 'yes' : 'no');
  return value === '-1' ? -1 : ['yes', '1', 'true'].includes(String(value)) ? 1 : 0;
}


export function buildGraph(collections, opts = {}) {
  const hour = opts.hour ?? campusHour();
  const allowed = PROFILES[opts.profile] ?? PROFILES.walk;
  const adj = new Map();
  const coords = new Map();
  // Direction-blind, so a junction reads as a junction even where every edge
  // leaving it is one-way. adj alone would call the tail of a one-way a dead end.
  const touching = new Map();
  const segments = [];
  const loose = [];

  const link = (a, b, factor, dir = 0) => {
    const [ka, kb] = [key(a), key(b)];
    if (ka === kb) return;
    coords.set(ka, a);
    coords.set(kb, b);
    if (!adj.has(ka)) adj.set(ka, new Map());
    if (!adj.has(kb)) adj.set(kb, new Map());
    if (!touching.has(ka)) touching.set(ka, new Set());
    if (!touching.has(kb)) touching.set(kb, new Set());
    touching.get(ka).add(kb);
    touching.get(kb).add(ka);
    const d = metres(a, b);
    const edge = { metres: d, cost: d * factor };
    const put = (from, to) => {
      const existing = adj.get(from).get(to);
      if (!existing || edge.cost < existing.cost) adj.get(from).set(to, edge);
    };
    if (dir >= 0) put(ka, kb);
    if (dir <= 0) put(kb, ka);
  };

  for (const collection of collections) {
    for (const feature of collection.features) {
      if (!passable(feature.properties?.access, hour)) continue;
      if (!allowed(feature.properties ?? {})) continue;
      const shortcut = feature.properties?.indoor === 'yes' || feature.properties?.highway === 'corridor'
        || feature.properties?.informal === 'yes';
      if (shortcut && !opts.shortcuts) continue;
      const dir = direction(feature.properties ?? {}, opts.profile);
      for (const line of lines(feature.geometry)) {
        for (let i = 1; i < line.length; i++) {
          link(line[i - 1], line[i], 1, dir);
          segments.push([line[i - 1], line[i], 1, dir]);
        }
        if (line.length >= 2 && dir === 0) loose.push([line[0], 1], [line[line.length - 1], 1]);
      }
    }
  }

  // OSM ways carry nodes tens of metres apart, so an end that sits exactly on a
  // road is still a stranger to every vertex on it. Splice it into the segment.
  const reach = opts.stitch ?? STITCH_M;
  for (const [end, factor] of loose) {
    if ((touching.get(key(end))?.size ?? 0) > 1) continue;
    let best = null;
    for (const [a, b, targetFactor, dir] of segments) {
      if (key(a) === key(end) || key(b) === key(end)) continue;
      const point = nearestOnSegment(end, a, b);
      const away = metres(end, point);
      if (away <= reach && (!best || away < best.away)) best = { away, point, a, b, targetFactor, dir };
    }
    if (!best) continue;
    link(end, best.point, factor);
    link(best.a, best.point, best.targetFactor, best.dir);
    link(best.point, best.b, best.targetFactor, best.dir);
  }

  const parts = components({ adj });
  const largest = Math.max(0, ...parts.map(part => part.length));
  if (largest >= LARGE_NETWORK) {
    for (const part of parts) {
      if (part.length >= FRAGMENT) continue;
      for (const k of part) { adj.delete(k); coords.delete(k); }
    }
  }
  return { adj, coords };
}

// Whether the network is in one piece, so direction is ignored: a one-way road
// still joins the places at either end of it.
export function components(graph) {
  const both = new Map([...graph.adj.keys()].map(k => [k, new Set()]));
  for (const [a, edges] of graph.adj) {
    for (const b of edges.keys()) { both.get(a).add(b); both.get(b).add(a); }
  }
  const seen = new Set();
  const found = [];
  for (const start of both.keys()) {
    if (seen.has(start)) continue;
    const stack = [start];
    const group = [];
    seen.add(start);
    while (stack.length) {
      const node = stack.pop();
      group.push(node);
      for (const next of both.get(node)) {
        if (!seen.has(next)) { seen.add(next); stack.push(next); }
      }
    }
    found.push(group);
  }
  return found;
}
