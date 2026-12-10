import { centroid, metres, validEntrances } from './geo.js';
import { deriveCategory } from './categorise.js';
import { plainName } from './cabins.js';
import { shownFeatures } from './stalls.js';

const clean = s => (s ?? '').toString().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase();
const words = s => clean(s).match(/[\p{L}\p{N}@._-]+/gu) ?? [];
// OSM spells it "Departmant" at least once on this campus, so match the stem.
const DEPARTMENT = /\bdepart\w*/i;
const acronym = name => words(name).filter(w => !DEPARTMENT.test(w) && !['of', 'and', 'the'].includes(w))
  .map(w => w[0]).join('');
// What a thing is, as someone would type it: "atm" for a node named after its bank.
const kindOf = p => p.amenity ? p.amenity.replace(/_/g, ' ') : null;
const aliases = (...values) => values.flatMap(v => Array.isArray(v) ? v : v ? String(v).split(';') : []);
const ROOM_KIND = { cabin: 'Cabin', cluster: 'Cluster', classroom: 'Classroom', seminar: 'Seminar hall', lab: 'Lab', office: 'Office', washroom: 'Washroom' };
export const isDemo = record => /placeholder|invented for a demo/i.test(record.note ?? '') || record.status === 'draft';

// Keep numbered rooms identifiable even before somebody surveys their name.
export const roomName = room => room.name || (room.room ? `Room ${room.room}` : ROOM_KIND[room.kind] || 'Room');
const NAMED_FLOORS = ['Ground floor', 'First floor', 'Second floor', 'Third floor', 'Fourth floor', 'Fifth floor'];
export const floorLabel = floor => Number.isInteger(floor)
  ? (NAMED_FLOORS[floor] ?? `Floor ${floor}`) : null;
export const destinationLabel = hit => hit?.kind === 'room'
  ? [hit.name, floorLabel(hit.floor)].filter(Boolean).join(' · ')
  : hit?.name ?? '';
export function resultContext(hit, categories = {}) {
  const floor = floorLabel(hit.floor);
  return hit.kind === 'room'
    ? [hit.within, floor, hit.cabin != null ? hit.record.name : null,
       hit.room ? `${hit.teacher || hit.cabin != null ? 'Cabin' : 'Room'} ${hit.room}` : null].filter(Boolean).join(' · ')
    : hit.amenity === 'stall' ? 'Stall'
    : categories[hit.category]?.label || (hit.kind === 'amenity' ? 'Campus amenity' : 'Campus place');
}


const GENERIC = {
  toilets: 'Toilets', drinking_water: 'Drinking water', bicycle_parking: 'Cycle parking',
  parking: 'Parking', atm: 'ATM', bench: 'Bench', shelter: 'Shelter',
  waste_basket: 'Waste bin', vending_machine: 'Vending machine', water_point: 'Water point'
};

// A pitch usually carries no name at all, just what is played on it.
const SPORT = {
  volleyball: 'Volleyball court', basketball: 'Basketball court',
  tennis: 'Tennis court', badminton: 'Badminton court', cricket: 'Cricket ground',
  football: 'Football ground', soccer: 'Football ground', hockey: 'Hockey ground',
  athletics: 'Athletics track', table_tennis: 'Table tennis', swimming: 'Swimming pool',
  skating: 'Skating rink', chess: 'Chess'
};

const PLACE = { stadium: 'Stadium', track: 'Running track', swimming_pool: 'Swimming pool',
                fitness_centre: 'Gym', sports_centre: 'Sports centre', pitch: 'Sports pitch',
                outdoor_seating: 'Outdoor seating', park: 'Park', garden: 'Garden' };

function sportName(p) {
  const first = String(p.sport ?? '').split(';')[0].trim();
  return SPORT[first] ?? PLACE[p.leisure] ?? null;
}

// A surveyed room carries its own point; older records only know their building.
export const roomPoint = (room, host) =>
  (Array.isArray(room.at) && room.at.length === 2 && room.at.every(Number.isFinite))
    ? room.at
    : centroid(host.geometry);

const genericName = p => GENERIC[p.amenity] ?? GENERIC[p.shop] ?? sportName(p) ?? null;

function entry(name, kind, coordinates, extra = {}) {
  return { name, kind, coordinates, ...extra };
}

export const popular = index => index.filter(e => e.popular).sort((a, b) => a.popular - b.popular);

export function buildIndex(data) {
  const index = [];

  for (const f of data.buildings.features) {
    const p = f.properties;
    if (!p.name && !p.amenity && !p.leisure && !p.shop) continue;
    if (!p.name && !genericName(p)) continue;
    const place = data.places.get(p['@id']);
    const gates = validEntrances(f.geometry,
      data.entrances?.get(p['@id']) ?? place?.entrances ?? place?.entrance);
    index.push(entry(p.name ?? genericName(p), 'building', gates[0] ?? centroid(f.geometry), {
      anchor: p['@id'],
      popular: place?.popular ?? null,
      gates,
      unnamed: !p.name,
      geometry: f.geometry,
      category: place?.category ?? p.category ?? deriveCategory(p),
      amenity: p.amenity ?? null,
      hours: p.opening_hours ?? null,
      alt: aliases(p.alt_name, p.short_name, place?.short_name, place?.aliases, kindOf(p),
        DEPARTMENT.test(p.name ?? '') || p.department ? acronym(p.name ?? '') : null),
      department: p.department ?? p.faculty ?? null
    }));
  }

  for (const f of data.amenities.features) {
    const p = f.properties;
    const name = p.name ?? genericName(p);
    if (!name) continue;
    index.push(entry(name, 'amenity', centroid(f.geometry), {
      anchor: p['@id'],
      popular: data.places.get(p['@id'])?.popular ?? null,
      amenity: p.amenity ?? null,
      hours: p.opening_hours ?? null,
      unnamed: !p.name,
      alt: aliases(p.short_name, kindOf(p))
    }));
  }

  for (const f of shownFeatures(data.features)) {
    const p = f.properties;
    const name = p.name ?? genericName(p);
    if (!name) continue;
    index.push(entry(name, 'feature', centroid(f.geometry), {
      id: p.id ?? null,
      amenity: p.amenity ?? null,
      unnamed: !p.name,
      alt: []
    }));
  }

  const hosts = new Map(data.buildings.features.map(f => [f.properties['@id'], f]));
  for (const r of data.rooms) {
    if (isDemo(r)) continue;
    const host = hosts.get(r.anchor);
    if (!host) continue;
    const place = data.places.get(r.anchor);
    const at = roomPoint(r, host);
    const shared = {
      record: r,
      cabin: null,
      teacher: null,
      department: r.department ?? host.properties.department ?? null,
      anchor: r.anchor,
      gates: validEntrances(host.geometry,
        data.entrances?.get(r.anchor) ?? place?.entrances ?? place?.entrance),
      geometry: host.geometry,
      floor: r.floor,
      category: place?.category ?? host.properties.category ?? deriveCategory(host.properties),
      within: host.properties.name ?? null
    };
    // A teacher is matched without their title, so "dr" alone finds nobody.
    const person = (teacher, room) => teacher
      ? { key: plainName(teacher), teacher, alt: aliases(room, plainName(teacher).split(' ').at(-1)) }
      : { alt: aliases(room) };
    if (r.kind === 'cluster') {
      index.push(entry(r.name, 'room', at, { ...shared, room: null, email: null, alt: aliases(r.aliases) }));
      // Cabins not filled in yet have nothing to search by.
      (r.cabins ?? []).forEach((c, cabin) => (c.teacher || c.room) && index.push(entry(c.teacher || `Cabin ${c.room}`,
        'room', at, { ...shared, cabin, room: c.room ?? null, email: null, ...person(c.teacher, c.room) })));
      continue;
    }
    const who = person(r.teacher, r.room);
    index.push(entry(r.teacher || roomName(r), 'room', at, {
      ...shared, room: r.room ?? null, email: r.email ?? null, ...who, alt: [...who.alt, ...aliases(r.aliases)]
    }));
  }

  return index.filter(e => e.coordinates);
}

// Fuzzy matching is deliberately limited to words; room numbers, emails and
// short acronyms must never silently resolve to a different identifier.
function oneTypo(a, b) {
  if (Math.abs(a.length - b.length) > 1) return false;
  if (a.length === b.length) {
    const diff = [...a].map((c, i) => c === b[i] ? -1 : i).filter(i => i >= 0);
    return diff.length <= 1 || diff.length === 2 && diff[1] === diff[0] + 1
      && a[diff[0]] === b[diff[1]] && a[diff[1]] === b[diff[0]];
  }
  const [short, long] = a.length < b.length ? [a, b] : [b, a];
  let i = 0, j = 0, skips = 0;
  while (i < short.length && j < long.length) {
    if (short[i] === long[j]) { i++; j++; }
    else { if (++skips > 1) return false; j++; }
  }
  return true;
}

export function search(index, query, limit = 8) {
  const query0 = clean(query);
  if (!query0) return [];
  const tokens0 = words(query0);
  if (!tokens0.length) return [];
  // Teachers are matched without their titles, so the query drops its titles for them too.
  const plainQ = plainName(query0);
  const plainTokens = words(plainQ);
  const scored = [];
  for (const e of index) {
    const [q, tokens] = e.key ? [plainQ, plainTokens] : [query0, tokens0];
    if (!q || !tokens.length) continue;
    const name = clean(e.key ?? e.name);
    const alt = (e.alt ?? []).map(clean);
    const fields = [name, ...alt, clean(e.within), clean(e.department), clean(e.email)];
    const vocabulary = fields.flatMap(words);
    if (tokens.some(t => /[0-9@]/.test(t) && !vocabulary.includes(t))) continue;
    let score;
    if (name === q || clean(e.email) === q || clean(e.room) === q) score = 0;
    else if (alt.includes(q)) score = 1;
    else if (name.startsWith(q)) score = 2;
    else if (name.includes(q)) score = 3;
    else {
      let fuzzy = 0;
      const matches = tokens.every(t => {
        const identifier = /[0-9@]/.test(t);
        if (vocabulary.some(w => w === t || !identifier && w.startsWith(t))) return true;
        if (identifier || t.length < 4) return false;
        if (vocabulary.some(w => /^[\p{L}]+$/u.test(w) && oneTypo(t, w))) { fuzzy++; return true; }
        return false;
      });
      if (!matches) continue;
      score = fuzzy ? 10 + fuzzy : 4;
    }
    // A numeric/email-only query is exact even when it occurs inside a title.
    if (/^[0-9]+$/.test(q) && !vocabulary.includes(q)) continue;
    scored.push({ entry: e, score, length: name.length });
  }
  scored.sort((a, b) => a.score - b.score || a.length - b.length
    || a.entry.name.localeCompare(b.entry.name));
  return scored.slice(0, limit).map(s => s.entry);
}

export function nearest(index, kinds, from, limit = 1) {
  const wanted = new Set(kinds);
  const scored = index
    .filter(e => e.amenity && wanted.has(e.amenity))
    .map(e => ({ entry: e, d: metres(from, e.coordinates) }))
    .sort((a, b) => a.d - b.d);
  return scored.slice(0, limit).map(s => ({ ...s.entry, distance: Math.round(s.d) }));
}
