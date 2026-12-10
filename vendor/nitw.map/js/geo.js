const R = 6371000;

export const CAMPUS_BOUNDS = [[79.5263, 17.9780], [79.5376, 17.9888]];
export const CAMPUS_CENTRE = [(79.5263 + 79.5376) / 2, (17.9780 + 17.9888) / 2];

export function metres(a, b) {
  const [lon1, lat1] = [a[0] * Math.PI / 180, a[1] * Math.PI / 180];
  const [lon2, lat2] = [b[0] * Math.PI / 180, b[1] * Math.PI / 180];
  const h = Math.sin((lat2 - lat1) / 2) ** 2
    + Math.cos(lat1) * Math.cos(lat2) * Math.sin((lon2 - lon1) / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

export function centroid(geometry) {
  const points = [];
  const walk = c => {
    if (typeof c[0] === 'number') points.push(c);
    else c.forEach(walk);
  };
  walk(geometry.coordinates);
  if (!points.length) return null;
  return [
    points.reduce((s, p) => s + p[0], 0) / points.length,
    points.reduce((s, p) => s + p[1], 0) / points.length
  ];
}

export const lines = geometry =>
  geometry?.type === 'LineString' ? [geometry.coordinates]
    : geometry?.type === 'MultiLineString' ? geometry.coordinates : [];

const isCoord = c => Array.isArray(c) && c.length === 2 && c.every(Number.isFinite);

export function validEntrances(geometry, entrances, maxDriftM = 150) {
  const middle = centroid(geometry);
  const list = (Array.isArray(entrances) && isCoord(entrances) ? [entrances] : entrances) || [];
  if (!Array.isArray(list) || !middle) return [];
  return list.filter(c => isCoord(c) && metres(c, middle) <= maxDriftM);
}

export function routingPoint(geometry, entrances, towards = null, maxDriftM = 150) {
  const middle = centroid(geometry);
  const gates = validEntrances(geometry, entrances, maxDriftM);
  if (!gates.length) return middle;
  if (!isCoord(towards)) return gates[0];
  return gates.reduce((best, c) =>
    metres(c, towards) < metres(best, towards) ? c : best, gates[0]);
}

const inRing = ([x, y], ring) => {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
};

export function contains(geometry, point) {
  const polygons = geometry?.type === 'Polygon' ? [geometry.coordinates]
    : geometry?.type === 'MultiPolygon' ? geometry.coordinates : [];
  return polygons.some(([outer, ...holes]) => inRing(point, outer) && !holes.some(h => inRing(point, h)));
}

export function distanceToPath(point, path) {
  let best = Infinity;
  for (let i = 1; i < path.length; i++) {
    best = Math.min(best, distanceToSegment(point, path[i - 1], path[i]));
  }
  return path.length === 1 ? metres(point, path[0]) : best;
}

export function nearestOnSegment(p, a, b) {
  const scale = Math.cos(a[1] * Math.PI / 180);
  const px = (p[0] - a[0]) * scale, py = p[1] - a[1];
  const bx = (b[0] - a[0]) * scale, by = b[1] - a[1];
  const len = bx * bx + by * by;
  const t = len === 0 ? 0 : Math.max(0, Math.min(1, (px * bx + py * by) / len));
  return [
    +(a[0] + (b[0] - a[0]) * t).toFixed(7),
    +(a[1] + (b[1] - a[1]) * t).toFixed(7)
  ];
}

function distanceToSegment(p, a, b) {
  return metres(p, nearestOnSegment(p, a, b));
}
