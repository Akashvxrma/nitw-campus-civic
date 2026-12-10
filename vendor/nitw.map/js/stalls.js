// Surveyed features in plain words, and the fest stalls among them. A stall shows on the map
// from 00:00 IST on its `since` day to 23:59 IST on its `until` day.
import { centroid, metres } from './geo.js';

const IST = 5.5 * 3600e3;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const KINDS = { stall: 'Stall', bicycle_parking: 'Cycle parking', drinking_water: 'Drinking water', parking: 'Parking',
  atm: 'ATM', bench: 'Bench', shelter: 'Shelter' };

export const campusDay = (at = new Date()) => new Date(new Date(at).getTime() + IST).toISOString().slice(0, 10);

export const isStall = p => p?.amenity === 'stall';

export const stallOpen = (p, at = new Date()) => isStall(p) && DAY.test(p.since ?? '') && DAY.test(p.until ?? '')
  && p.since <= campusDay(at) && campusDay(at) <= p.until;

export const shownFeatures = (collection, at = new Date()) => (collection?.features ?? [])
  .filter(f => f?.geometry && (!isStall(f.properties) || stallOpen(f.properties, at)));

export const findStall = (collection, id, at = new Date()) => (id && (collection?.features ?? [])
  .find(f => f.properties?.id === id && stallOpen(f.properties, at))) || null;

export function featureKind(p, categories = {}) {
  if (p?.amenity) return KINDS[p.amenity] ?? p.amenity.replace(/_/g, ' ').replace(/^./, c => c.toUpperCase());
  return categories[p?.category]?.label ?? 'Campus feature';
}

export const featureLabel = (p, categories) => p?.name || featureKind(p, categories);

const dayMonth = ([, m, d]) => `${Number(d)} ${MONTHS[m - 1]}`;
export function stallDates(p) {
  if (!DAY.test(p?.since ?? '') || !DAY.test(p?.until ?? '')) return null;
  const [a, b] = [p.since.split('-'), p.until.split('-')];
  if (p.since === p.until) return dayMonth(a);
  if (a[0] === b[0] && a[1] === b[1]) return `${Number(a[2])}–${dayMonth(b)}`;
  return a[0] === b[0] ? `${dayMonth(a)} – ${dayMonth(b)}` : `${dayMonth(a)} ${a[0]} – ${dayMonth(b)} ${b[0]}`;
}

// The stall numbers an event's room names: 'Stall 4', 'Stalls 1 to 3' (1, 2, 3), 'Stalls 20 and 21' (20, 21).
export function stallNumbers(room) {
  if (!/^stalls?\s/i.test(room ?? '')) return [];
  const n = (room.match(/\d+/g) ?? []).map(Number);
  if (n.length === 2 && /\bto\b|[–-]/.test(room)) return Array.from({ length: n[1] - n[0] + 1 }, (_, i) => n[0] + i);
  return n;
}

export function nearestBuilding(geometry, buildings, within = 250) {
  const at = geometry && centroid(geometry);
  if (!at) return null;
  let best = null, distance = within;
  for (const f of buildings?.features ?? []) {
    if (!f.properties?.building || !f.properties.name || !f.geometry) continue;
    const middle = centroid(f.geometry);
    const d = middle ? metres(at, middle) : Infinity;
    if (d < distance) { best = f.properties.name; distance = d; }
  }
  return best;
}
