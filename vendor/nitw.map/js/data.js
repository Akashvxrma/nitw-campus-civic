import { deriveCategory } from './categorise.js';
const json = path => fetch(path).then(r => {
  if (!r.ok) throw new Error(`${r.status} ${path}`);
  return r.json();
});

export function correct(collection, overrides) {
  if (!overrides.size) return collection;
  return {
    ...collection,
    features: collection.features.map(f => {
      const record = overrides.get(f.properties?.['@id']);
      if (!record) return f;
      const properties = { ...f.properties };
      for (const [key, value] of Object.entries(record.tags ?? {})) {
        if (value === null) delete properties[key];
        else properties[key] = value;
      }
      return { ...f, properties };
    })
  };
}

const gateKey = c => `${c[0].toFixed(7)},${c[1].toFixed(7)}`;

// An OSM entrance is a node of the building's own outline, so it matches a ring
// coordinate exactly. Exits and emergency doors are not somewhere to route to.
// entrance=no means 'not a way in'. parking is for vehicles, so it is not
// somewhere to send someone walking.
const ROUTABLE = new Set(['yes', 'main', 'secondary', 'service', 'entrance', 'staircase']);

export function gatesOf(buildings, entrances, places) {
  const owner = new Map();
  for (const f of buildings.features) {
    const g = f.geometry ?? {};
    const rings = g.type === 'Polygon' ? g.coordinates
      : g.type === 'MultiPolygon' ? g.coordinates.flat() : [];
    for (const ring of rings) for (const c of ring) owner.set(gateKey(c), f.properties['@id']);
  }

  const found = new Map();
  const add = (id, coord, kind = 'yes') => {
    if (!found.has(id)) found.set(id, []);
    found.get(id).push({ coord, kind });
  };

  for (const f of entrances.features ?? []) {
    if (!ROUTABLE.has(f.properties?.entrance)) continue;
    const coord = f.geometry?.coordinates;
    const id = coord && owner.get(gateKey(coord));
    if (id) add(id, coord, f.properties.entrance);
  }

  for (const [anchor, place] of places) {
    const curated = place.entrances ?? place.entrance;
    if (!curated) continue;
    const list = Array.isArray(curated[0]) ? curated : [curated];
    for (const coord of list) add(anchor, coord);
  }

  const academic = new Set(buildings.features
    .filter(f => (places.get(f.properties['@id'])?.category ?? deriveCategory(f.properties)) === 'academic')
    .map(f => f.properties['@id']));
  const gates = new Map();
  for (const [id, list] of found) {
    const main = list.filter(g => g.kind === 'main');
    gates.set(id, (academic.has(id) && main.length ? main : list).map(g => g.coord));
  }
  return gates;
}

const FILES = {
  categories: 'data/categories.json', places: 'data/curated/places.json', paths: 'data/curated/paths.json',
  features: 'data/curated/features.json', rooms: 'data/curated/rooms.json',
  construction: 'data/curated/construction.json', tags: 'data/curated/tags.json',
  buildings: 'data/raw/buildings.json', roads: 'data/raw/roads.json', amenities: 'data/raw/amenities.json',
  entrances: 'data/raw/entrances.json'
};

export async function loadFiles() {
  const names = Object.keys(FILES);
  const blobs = await Promise.all(names.map(name => json(FILES[name])));
  return Object.fromEntries(names.map((name, i) => [name, blobs[i]]));
}

// Everything the map shows, worked out from the files. The survey preview calls it again with changes merged in.
export function deriveData({ categories, places, paths, features, rooms, construction, tags, buildings, roads,
  amenities, entrances }) {
  const overrides = new Map(tags.filter(t => t.anchor).map(t => [t.anchor, t]));
  const byAnchor = new Map(places.map(p => [p.anchor, p]));
  const corrected = correct(buildings, overrides);
  return {
    categories,
    places: byAnchor,
    entrances: gatesOf(corrected, entrances, byAnchor),
    paths,
    features,
    rooms,
    constructionSites: construction.filter(c => !c.anchor && c.geometry),
    construction: new Map(construction.filter(c => c.anchor).map(c => [c.anchor, c])),
    buildings: corrected,
    roads: correct(roads, overrides),
    amenities: correct(amenities, overrides)
  };
}

export async function loadData() {
  return deriveData(await loadFiles());
}
