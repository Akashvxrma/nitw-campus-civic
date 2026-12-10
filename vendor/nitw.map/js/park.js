import { centroid, distanceToPath, lines, metres } from './geo.js';
import { SPEED_MS, findRoute, minutesFor, nearestNode, nearestEdge, routesTo, snapGap } from './route.js';

// How much further than walking a vehicle has to leave you before splitting the
// trip is worth it. The test is deliberately relative: building centres sit a
// median 23 m from the nearest mapped way even on foot, so an absolute threshold
// would either split every trip or none of them.
export const SPLIT_M = 40;
// Past this, a lot is a detour rather than somewhere to leave the vehicle.
export const LOT_M = 120;

const LOT_AMENITY = { drive: 'parking', cycle: 'bicycle_parking' };

export function parkingLots(collections, profile) {
  const amenity = LOT_AMENITY[profile];
  if (!amenity) return [];
  const found = [];
  for (const collection of collections) {
    for (const feature of collection?.features ?? []) {
      if (feature.properties?.amenity !== amenity) continue;
      const coord = centroid(feature.geometry);
      if (coord) found.push({ coord, name: feature.properties.name ?? null });
    }
  }
  return found;
}

export function nearestLot(lots, at, within = LOT_M) {
  let best = null;
  for (const lot of lots) {
    const away = metres(at, lot.coord);
    if (away <= within && (!best || away < best.away)) best = { ...lot, away };
  }
  return best;
}

// Barely any campus way carries a name, so this usually answers null and the
// step reads "park here". It gets better on its own as ways are named in OSM.
export function wayNameAt(collections, at, within = 30) {
  let best = null;
  for (const collection of collections) {
    for (const feature of collection?.features ?? []) {
      const name = feature.properties?.name;
      if (!name) continue;
      for (const line of lines(feature.geometry)) {
        const away = distanceToPath(at, line);
        if (away <= within && (!best || away < best.away)) best = { name, away };
      }
    }
  }
  return best?.name ?? null;
}

// When the vehicle network does not connect to B at all, ride as close as it
// does reach. Only a flood from A can say which nodes are actually on offer:
// the nearest node overall may sit in a component the rider cannot enter.
function reachableNearest(graph, from, to) {
  const start = nearestNode(graph, from);
  if (!start) return null;
  const seen = new Set([start]);
  const stack = [start];
  let best = start;
  let away = metres(graph.coords.get(start), to);
  while (stack.length) {
    for (const next of graph.adj.get(stack.pop()).keys()) {
      if (seen.has(next)) continue;
      seen.add(next);
      stack.push(next);
      const d = metres(graph.coords.get(next), to);
      if (d < away) { away = d; best = next; }
    }
  }
  return graph.coords.get(best);
}

function join(route, at, profile, which) {
  const edge = which === 'end' ? route.coordinates.length - 1 : 0;
  const from = route.coordinates[edge];
  const hop = metres(from, at);
  // Close enough to be the same spot: land exactly on it rather than adding a
  // second vertex a few centimetres away.
  if (hop < 0.5) { route.coordinates[edge] = at; return; }
  if (which === 'end') route.coordinates.push(at);
  else route.coordinates.unshift(at);
  (route.approaches ??= []).push([from, at]);
  route.distance += hop;
  route.minutes = minutesFor(route.distance, profile);
}

const trip = (legs, park = null) => legs[0].route && {
  legs, park,
  distance: legs.reduce((sum, l) => sum + l.route.distance, 0),
  minutes: legs.reduce((sum, l) => sum + l.route.minutes, 0)
};

// One journey, in one or two legs. Two when the vehicle cannot get near the
// destination: ride to somewhere it can be left, walk the rest.
export function planTrip({ profile, vehicle, walk, from, to, lots = [], ways = [] }) {
  const direct = findRoute(vehicle, from, to, profile);
  const whole = () => (direct ? trip([{ mode: profile, route: direct }]) : null);
  if (profile === 'walk') return whole();

  // Two ways a vehicle can fail you: it reaches B but stops well short of it,
  // or it does not reach B's part of the network at all.
  const short = direct && snapGap(vehicle, to) - snapGap(walk, to) > SPLIT_M;
  if (direct && !short) return whole();

  const end = direct
    ? direct.coordinates[direct.coordinates.length - 1]
    : reachableNearest(vehicle, from, to);
  if (!end) return whole();

  const radius = Math.max(LOT_M * 2, metres(end, to) + LOT_M);
  const candidates = [...vehicle.coords.values()].filter(coord => metres(coord, to) <= radius)
    .map(coord => ({ coord, name: null, verified: false }));
  candidates.push({ coord: nearestEdge(vehicle, to)?.point ?? end, name: null, verified: false });
  candidates.push(...lots.filter(lot => metres(lot.coord, to) <= radius)
    .map(lot => ({ ...lot, verified: true })));
  const targets = candidates.map(p => p.coord);
  const rides = routesTo(vehicle, from, targets, profile);
  const walks = routesTo(walk, to, targets, 'walk', true);
  const choices = candidates.flatMap((park, i) => {
    const ride = rides[i], stroll = walks[i];
    if (!ride || !stroll) return [];
    join(ride, park.coord, profile, 'end');
    join(stroll, park.coord, 'walk', 'start');
    park.road = park.verified ? null : wayNameAt(ways, park.coord);
    const result = trip([{ mode: profile, route: ride }, { mode: 'walk', route: stroll }], park);
    result.seconds = ride.distance / SPEED_MS[profile] + stroll.distance / SPEED_MS.walk;
    return [result];
  }).sort((a, b) => a.seconds - b.seconds);
  const best = choices[0];
  // Prefer a mapped parking facility when it adds no more than a minute.
  return choices.find(c => c.park.verified && c.seconds <= best.seconds + 60) ?? best ?? whole();
}

export function planJourney(options) {
  const endpoints = end => end.gates?.length ? end.gates : [end.coord];
  let best = null, bestSeconds = Infinity;
  for (const from of endpoints(options.from)) for (const to of endpoints(options.to)) {
    const result = planTrip({ ...options, from, to });
    if (!result) continue;
    const seconds = result.legs.reduce((sum, leg) => sum + leg.route.distance / SPEED_MS[leg.mode], 0) +
      (metres(from, result.legs[0].route.coordinates[0]) +
       metres(to, result.legs.at(-1).route.coordinates.at(-1))) / SPEED_MS.walk;
    if (seconds < bestSeconds) { bestSeconds = seconds; best = { ...result, from, to }; }
  }
  return best;
}
