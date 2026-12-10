// Parsed in the eager router, so no spatial imports here (they would land in the entry bundle).
// The lazy map page checks the point is on campus before routing (useMapPage).
export type MapSearch = { to?: string; lng?: number; lat?: number; label?: string };

const inRange = (v: unknown, min: number, max: number) => {
  const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() ? Number(v) : NaN;
  return Number.isFinite(n) && n >= min && n <= max ? n : undefined;
};

/** Hand-typed or shared URLs: keep an anchor only if well formed, and a point only if it is a real coordinate. */
export function parseMapSearch(search: Record<string, unknown>): MapSearch {
  const lng = inRange(search.lng, -180, 180);
  const lat = inRange(search.lat, -90, 90);
  const to = typeof search.to === 'string' && /^(node|way|relation)\/\d{1,15}$/.test(search.to) ? search.to : undefined;
  const label = typeof search.label === 'string' ? search.label.slice(0, 120) : undefined;
  return lng !== undefined && lat !== undefined ? { to, lng, lat, label } : {};
}
