import { metres, key } from './graph.js';
import { nearestOnSegment } from './geo.js';

// Campus pace: a bike weaving between pedestrians is nowhere near road speed,
// and nothing on site is worth driving fast on.
export const SPEED_MS = { walk: 1.35, cycle: 4.2, drive: 6.9 };

export function nearestNode(graph, coord) {
  let best = null;
  let bestDistance = Infinity;
  for (const [k, c] of graph.coords) {
    const d = metres(coord, c);
    if (d < bestDistance) { bestDistance = d; best = k; }
  }
  return best;
}

// Snap to an actual edge, preserving its direction. Long ways no longer pull
// an endpoint all the way back to an arbitrary OSM vertex.
export function nearestEdge(graph, coord) {
  let best = null;
  for (const [a, neighbours] of graph.adj) for (const [b, edge] of neighbours) {
    const point = nearestOnSegment(coord, graph.coords.get(a), graph.coords.get(b));
    const gap = metres(coord, point);
    if (!best || gap < best.gap) best = { a, b, edge, point, gap };
  }
  return best;
}

export function snapGap(graph, coord) {
  return nearestEdge(graph, coord)?.gap ?? Infinity;
}

function insertEndpoint(graph, at) {
  // Already a vertex: nothing to split. Park-and-walk asks this for dozens of
  // candidates per trip, and the edge scan below is the expensive part.
  if (graph.coords.has(key(at))) return key(at);
  const snap = nearestEdge(graph, at);
  if (!snap) return null;
  const k = key(snap.point);
  if (graph.coords.has(k)) return k;
  graph.coords.set(k, snap.point);
  graph.adj.set(k, new Map());
  const connect = (a, b, original) => {
    const distance = metres(graph.coords.get(a), graph.coords.get(b));
    graph.adj.get(a).set(b, { metres: distance, cost: distance * original.cost / original.metres });
  };
  const reverse = graph.adj.get(snap.b).get(snap.a);
  graph.adj.get(snap.a).delete(snap.b);
  connect(snap.a, k, snap.edge);
  connect(k, snap.b, snap.edge);
  if (reverse) {
    graph.adj.get(snap.b).delete(snap.a);
    connect(snap.b, k, reverse);
    connect(k, snap.a, reverse);
  }
  return k;
}

export const minutesFor = (distance, profile = 'walk') =>
  Math.max(1, Math.round(distance / (SPEED_MS[profile] ?? SPEED_MS.walk) / 60));

export function findRoute(graph, fromCoord, toCoord, profile = 'walk') {
  // Queries may share the cached graph. Insertions belong only to this route.
  graph = { coords: new Map(graph.coords),
    adj: new Map([...graph.adj].map(([k, edges]) => [k, new Map(edges)])) };
  const start = insertEndpoint(graph, fromCoord);
  const goal = insertEndpoint(graph, toCoord);
  if (!start || !goal) return null;

  const goalCoord = graph.coords.get(goal);
  const h = k => metres(graph.coords.get(k), goalCoord);

  const g = new Map([[start, 0]]);
  const cameFrom = new Map();
  const open = new Set([start]);

  while (open.size) {
    let current = null;
    let bestF = Infinity;
    for (const k of open) {
      const f = g.get(k) + h(k);
      if (f < bestF) { bestF = f; current = k; }
    }
    if (current === goal) break;
    open.delete(current);

    for (const [next, edge] of graph.adj.get(current)) {
      const tentative = g.get(current) + edge.cost;
      if (tentative < (g.get(next) ?? Infinity)) {
        g.set(next, tentative);
        cameFrom.set(next, current);
        open.add(next);
      }
    }
  }

  if (!g.has(goal)) return null;

  const path = [goal];
  while (cameFrom.has(path[0])) path.unshift(cameFrom.get(path[0]));
  if (path[0] !== start) return null;

  let distance = 0;
  for (let i = 1; i < path.length; i++) {
    distance += graph.adj.get(path[i - 1]).get(path[i]).metres;
  }

  return {
    coordinates: path.map(k => graph.coords.get(k)),
    distance,
    minutes: minutesFor(distance, profile)
  };
}

// One shortest-path tree answers every transfer query. Reverse traversal finds
// routes towards a destination while retaining the original one-way rules.
export function routesTo(graph, anchor, targets, profile = 'walk', reverse = false) {
  graph = { coords: new Map(graph.coords),
    adj: new Map([...graph.adj].map(([k, edges]) => [k, new Map(edges)])) };
  const start = insertEndpoint(graph, anchor);
  const ends = targets.map(at => insertEndpoint(graph, at));
  if (!start) return targets.map(() => null);
  const adj = reverse ? new Map([...graph.coords.keys()].map(k => [k, new Map()])) : graph.adj;
  if (reverse) for (const [a, edges] of graph.adj) for (const [b, edge] of edges) adj.get(b).set(a, edge);
  const costs = new Map([[start, 0]]), previous = new Map(), open = new Set([start]);
  while (open.size) {
    let current;
    for (const k of open) if (current === undefined || costs.get(k) < costs.get(current)) current = k;
    open.delete(current);
    for (const [next, edge] of adj.get(current)) {
      const cost = costs.get(current) + edge.cost;
      if (cost < (costs.get(next) ?? Infinity)) {
        costs.set(next, cost); previous.set(next, current); open.add(next);
      }
    }
  }
  return ends.map(end => {
    if (!costs.has(end)) return null;
    const path = [end];
    while (previous.has(path[0])) path.unshift(previous.get(path[0]));
    let distance = 0;
    for (let i = 1; i < path.length; i++) distance += adj.get(path[i - 1]).get(path[i]).metres;
    if (reverse) path.reverse();
    return { coordinates: path.map(k => graph.coords.get(k)), distance, minutes: minutesFor(distance, profile) };
  });
}
