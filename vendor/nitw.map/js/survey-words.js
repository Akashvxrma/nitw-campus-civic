// A survey change in plain words, for the review page's cards and the preview's marks.
// No imports: backend/sync_shared.py copies this file into the review page as it is.

const FLOORS = ['Ground floor', 'First floor', 'Second floor', 'Third floor', 'Fourth floor', 'Fifth floor'];
export const floorName = n => (Number.isInteger(n) ? FLOORS[n] ?? `Floor ${n}` : null);

export const ROOM_KINDS = { cabin: 'Cabin', classroom: 'Classroom', seminar: 'Seminar hall', lab: 'Lab', office: 'Office',
  washroom: 'Washroom', other: 'Other' };
export const WALL_NAMES = { left: 'Left wall', front: 'Far wall', right: 'Right wall', back: 'Door wall' };
const AMENITIES = { bicycle_parking: 'cycle parking', drinking_water: 'drinking water', parking: 'car parking' };
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const GEO = new Set(['paths.json', 'features.json']);
const plain = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const props = (file, record) => (plain(record) ? (GEO.has(file) ? record.properties : record) : null) ?? {};
const text = value => (value === undefined || value === null || value === '' ? null : String(value));
const capital = s => s && s[0].toUpperCase() + s.slice(1);
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

export const amenityName = amenity => (text(amenity) ? AMENITIES[amenity] ?? String(amenity).replace(/_/g, ' ') : null);

export function dateName(value) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value ?? '');
  return m && MONTHS[m[2] - 1] ? `${Number(m[3])} ${MONTHS[m[2] - 1]} ${m[1]}` : text(value);
}

// Metres along a line, near enough at this latitude.
export function pathLength(geometry) {
  const lines = geometry?.type === 'LineString' ? [geometry.coordinates]
    : geometry?.type === 'MultiLineString' ? geometry.coordinates : [];
  let metres = 0;
  for (const line of lines) {
    for (let i = 1; i < (Array.isArray(line) ? line.length : 0); i++) {
      const [a, b] = [line[i - 1], line[i]];
      if (!Array.isArray(a) || !Array.isArray(b)) continue;
      const k = Math.cos(((a[1] + b[1]) / 2) * Math.PI / 180);
      metres += Math.hypot((b[0] - a[0]) * k, b[1] - a[1]) * 111320;
    }
  }
  return Number.isFinite(metres) ? metres : 0;
}

const roomWhat = p => {
  if (p.kind === 'cluster') return text(p.name) ?? 'Unnamed cluster';
  const number = text(p.room), name = text(p.name);
  if (p.kind === 'cabin') return [number, number ? null : name].filter(Boolean).join(' ') || 'Cabin';
  if (number && name) return `Room ${number} "${name}"`;
  return number ? `Room ${number}` : name ?? ROOM_KINDS[p.kind] ?? 'Room';
};

export function markLabel(file, record) {
  const p = props(file, record);
  if (file === 'rooms.json') return roomWhat(p);
  if (file === 'features.json') return text(p.name) ?? capital(amenityName(p.amenity) ?? '') ?? '';
  return text(p.name) ?? text(p.highway) ?? '';
}

const where = (building, floor) => [building, floor === null ? null : building ? floor.toLowerCase() : floor]
  .filter(Boolean).join(', ') || null;

function noun(file, p) {
  if (file === 'rooms.json') return p.kind === 'cluster' ? 'cabin cluster' : p.kind === 'cabin' ? 'cabin' : 'room';
  if (file === 'places.json') return String(p.anchor ?? '').startsWith('node/') ? 'place' : 'building';
  if (file === 'paths.json') return 'path';
  if (file === 'features.json') return amenityName(p.amenity) ?? 'map feature';
  if (file === 'construction.json') return 'construction';
  return 'tags';
}

const FIELDS = {
  'places.json': [['category', 'Category'], ['levels', 'Floors'], ['short_name', 'Short name'], ['entrances', 'Gates'],
    ['aliases', 'Also called'], ['note', 'Note']],
  'rooms.json': [['floor', 'Floor'], ['room', 'Number'], ['name', 'Name'], ['kind', 'Kind'], ['teacher', 'Teacher'],
    ['cabins', 'Cabins'], ['note', 'Note']],
  'paths.json': [['highway', 'Kind'], ['access', 'Access'], ['note', 'Note']],
  'features.json': [['amenity', 'What'], ['name', 'Name'], ['capacity', 'Capacity'], ['covered', 'Covered'], ['since', 'From'],
    ['until', 'Until'], ['note', 'Note']],
  'construction.json': [['since', 'Since'], ['until', 'Until'], ['note', 'Note']],
  'tags.json': [['tags', 'Tags']]
};

function shown(field, value, categories) {
  if (value === undefined || value === null || value === '') return '—';
  if (field === 'category') return categories[value] ?? String(value);
  if (field === 'floor') return floorName(value) ?? String(value);
  if (field === 'kind') return ROOM_KINDS[value] ?? String(value);
  if (field === 'amenity') return amenityName(value);
  if (field === 'covered') return value ? 'yes' : 'no';
  if (field === 'since' || field === 'until') return dateName(value);
  if (field === 'entrances') return Array.isArray(value) ? String(Array.isArray(value[0]) ? value.length : 1) : '—';
  if (field === 'cabins') return Array.isArray(value) ? plural(value.length, 'cabin') : '—';
  if (field === 'aliases') return Array.isArray(value) ? value.join(', ') : String(value);
  if (field === 'tags') return plain(value) ? Object.entries(value).map(([k, v]) => `${k}=${v}`).join(', ') : String(value);
  return String(value);
}

function details(file, p, building, categories, record) {
  if (file === 'rooms.json') {
    const at = where(building, floorName(p.floor));
    if (p.kind === 'cluster') return [at, Array.isArray(p.cabins) ? plural(p.cabins.length, 'cabin') : null];
    const kind = text(p.room) || text(p.name) ? ROOM_KINDS[p.kind] : null;
    return [p.kind === 'cabin' ? text(p.room) && text(p.name) : kind, text(p.teacher), at];
  }
  if (file === 'places.json') {
    const gates = shown('entrances', p.entrances, categories);
    return [p.category ? shown('category', p.category, categories) : null,
      Number.isInteger(p.levels) ? plural(p.levels, 'floor') : null,
      text(p.short_name) ? `short name "${p.short_name}"` : null, gates === '—' ? null : plural(Number(gates), 'gate')];
  }
  if (file === 'paths.json') {
    const metres = pathLength(record?.geometry);
    return [text(p.access), metres ? `about ${Math.max(10, Math.round(metres / 10) * 10)} m` : null];
  }
  if (file === 'features.json') {
    return [text(p.name) ? `"${p.name}"` : null, Number.isFinite(p.capacity) ? `capacity ${p.capacity}` : null,
      p.covered ? 'covered' : null, p.since || p.until ? `${dateName(p.since) ?? '?'} to ${dateName(p.until) ?? '?'}` : null];
  }
  if (file === 'construction.json') {
    return [p.since ? `since ${dateName(p.since)}` : null, p.until ? `until ${dateName(p.until)}` : null];
  }
  return [];
}

function what(file, p, building) {
  if (file === 'rooms.json') return roomWhat(p);
  if (file === 'paths.json') return text(p.highway);
  if (file === 'features.json') return null;
  return building ?? text(p.anchor);
}

// change: an item from GET /admin/api/survey. categories: category key → label.
export function describe(change, categories = {}) {
  const { file, op, opFrom, record, before, after, building } = change;
  const p = props(file, record);
  const known = opFrom !== 'sent';
  const word = noun(file, p);
  const heading = known ? `${op === 'edit' ? 'Edit' : 'New'} ${word}` : capital(word);
  const fields = known && op === 'edit' && plain(before)
    ? (FIELDS[file] ?? []).map(([field, label]) => {
      const [old, now] = [props(file, before)[field], props(file, after)[field]];
      return JSON.stringify(old) === JSON.stringify(now) ? null
        : { label, before: shown(field, old, categories), after: shown(field, now, categories) };
    }).filter(Boolean)
    : null;
  return {
    heading, what: what(file, p, building),
    details: fields && file === 'places.json' ? [] : details(file, p, building, categories, record).filter(Boolean),
    opNote: known ? null : "New or edit: can't check GitHub right now",
    note: file === 'tags.json' ? null : text(p.note),
    fields,
    cabins: file === 'rooms.json' && p.kind === 'cluster' && Array.isArray(p.cabins) ? p.cabins : null
  };
}
