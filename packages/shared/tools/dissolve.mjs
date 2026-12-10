// Merges clipped grid cells into polygons: shared edges cancel, the rest chain into rings.
const key = ([x, y]) => `${x.toFixed(4)},${y.toFixed(4)}`;

const area = (ring) =>
  ring.reduce((sum, [x, y], i) => {
    const [nx, ny] = ring[(i + 1) % ring.length];
    return sum + x * ny - nx * y;
  }, 0) / 2;

const inRing = ([x, y], ring) =>
  ring.reduce((inside, [xi, yi], i) => {
    const [xj, yj] = ring[(i + ring.length - 1) % ring.length];
    return (yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi ? !inside : inside;
  }, false);

/** Cuts axis-aligned edges at every vertex on the same grid line, so neighbours match exactly. */
function split([a, b], vertices) {
  const axis = Math.abs(a[0] - b[0]) < 1e-6 ? 1 : Math.abs(a[1] - b[1]) < 1e-6 ? 0 : null;
  if (axis === null) return [[a, b]];
  const other = 1 - axis;
  const [lo, hi] = [Math.min(a[axis], b[axis]), Math.max(a[axis], b[axis])];
  const cuts = vertices
    .filter((v) => Math.abs(v[other] - a[other]) < 1e-6 && v[axis] > lo + 1e-6 && v[axis] < hi - 1e-6)
    .sort((p, q) => (a[axis] < b[axis] ? p[axis] - q[axis] : q[axis] - p[axis]));
  const points = [a, ...cuts, b];
  return points.slice(1).map((p, i) => [points[i], p]);
}

const collinear = (a, b, c) => Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) < 1e-4;

export function dissolve(pieces) {
  // One winding for every piece, so a shared edge appears once in each direction.
  const wound = pieces.map((p) => (area(p) > 0 ? p : [...p].reverse()));
  const vertices = [...new Map(wound.flat().map((v) => [key(v), v])).values()];
  const edges = new Map();
  for (const piece of wound) {
    for (let i = 0; i < piece.length; i++) {
      for (const [a, b] of split([piece[i], piece[(i + 1) % piece.length]], vertices)) {
        if (key(a) === key(b)) continue;
        const reverse = `${key(b)}>${key(a)}`;
        if (edges.has(reverse)) edges.delete(reverse);
        else edges.set(`${key(a)}>${key(b)}`, [a, b]);
      }
    }
  }
  const from = new Map();
  for (const [a, b] of edges.values()) from.set(key(a), [...(from.get(key(a)) ?? []), b]);

  const rings = [];
  for (const [start, targets] of from) {
    while (targets.length) {
      const ring = [];
      let at = start;
      do {
        const next = from.get(at).pop();
        ring.push(next);
        at = key(next);
      } while (at !== start);
      const simple = ring.filter((p, i) => !collinear(ring.at(i - 1), p, ring[(i + 1) % ring.length]));
      if (simple.length > 2 && Math.abs(area(simple)) > 1) rings.push(simple);
    }
  }
  const polygons = rings.filter((r) => area(r) > 0).map((r) => [r]);
  for (const hole of rings.filter((r) => area(r) < 0)) {
    const mid = [(hole[0][0] + hole[1][0]) / 2, (hole[0][1] + hole[1][1]) / 2];
    const owners = polygons.filter(([outer]) => inRing(mid, outer)).sort((a, b) => area(a[0]) - area(b[0]));
    owners[0]?.push(hole);
  }
  return polygons;
}
