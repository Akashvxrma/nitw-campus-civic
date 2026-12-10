import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildIndex, search, destinationLabel, floorLabel, resultContext } from '../js/search.js';
import { centroid } from '../js/geo.js';

const load = () => ({
  buildings: JSON.parse(readFileSync('data/raw/buildings.json', 'utf8')),
  amenities: JSON.parse(readFileSync('data/raw/amenities.json', 'utf8')),
  features: { type: 'FeatureCollection', features: [] },
  rooms: [],
  places: new Map()
});

test('index covers named buildings and amenities', () => {
  const index = buildIndex(load());
  assert.ok(index.filter(e => e.kind === 'building').length > 60);
  assert.ok(index.filter(e => e.kind === 'amenity').length > 5);
});

test('every entry has usable coordinates', () => {
  for (const e of buildIndex(load())) {
    assert.ok(Array.isArray(e.coordinates) && e.coordinates.length === 2, e.name);
    assert.ok(Number.isFinite(e.coordinates[0]) && Number.isFinite(e.coordinates[1]), e.name);
  }
});

test('unnamed features are left out', () => {
  const index = buildIndex(load());
  assert.equal(index.filter(e => !e.name).length, 0);
});

test('finds a hostel by partial name', () => {
  const hits = search(buildIndex(load()), 'ramaapa');
  assert.ok(hits.length);
  assert.match(hits[0].name, /Ramaapa/i);
});

test('search is case insensitive', () => {
  const index = buildIndex(load());
  assert.equal(search(index, 'WORKSHOP').length, search(index, 'workshop').length);
});

test('an exact name outranks a longer one containing it', () => {
  const index = [
    { name: 'Workshop', kind: 'building', coordinates: [79.53, 17.98], alt: [] },
    { name: 'Workshop Annexe Building', kind: 'building', coordinates: [79.53, 17.98], alt: [] }
  ];
  assert.equal(search(index, 'workshop')[0].name, 'Workshop');
});

test('a prefix match outranks a mid-string match', () => {
  const index = [
    { name: 'Central Library', kind: 'building', coordinates: [79.53, 17.98], alt: [] },
    { name: 'Library', kind: 'building', coordinates: [79.53, 17.98], alt: [] }
  ];
  assert.equal(search(index, 'lib')[0].name, 'Library');
});

test('alternate names are searchable', () => {
  const index = [{
    name: 'Ramaapa Hostel', kind: 'building', coordinates: [79.53, 17.98],
    alt: ['1.8K Hall of Residence']
  }];
  assert.equal(search(index, '1.8k').length, 1);
});

test('an empty query returns nothing rather than everything', () => {
  const index = buildIndex(load());
  assert.deepEqual(search(index, ''), []);
  assert.deepEqual(search(index, '   '), []);
});

test('results are capped', () => {
  assert.ok(search(buildIndex(load()), 'a', 5).length <= 5);
});

test('rooms are indexed against their building and carry the floor', () => {
  const data = load();
  const host = data.buildings.features.find(f => f.properties.name);
  data.rooms = [{ anchor: host.properties['@id'], floor: 2, name: 'Dr Sharma', room: '204' }];
  const hits = search(buildIndex(data), 'sharma');
  assert.equal(hits.length, 1);
  assert.equal(hits[0].floor, 2);
  assert.equal(hits[0].within, host.properties.name);
});

test('a room whose building is missing is skipped, not crashed on', () => {
  const data = load();
  data.rooms = [{ anchor: 'way/does-not-exist', floor: 1, name: 'Ghost' }];
  assert.equal(search(buildIndex(data), 'ghost').length, 0);
});

test('a curated entrance is preferred over the centroid', () => {
  const data = load();
  const host = data.buildings.features.find(f => f.properties.name);
  const near = centroid(host.geometry);
  const entrance = [near[0] + 0.0003, near[1]];
  data.places = new Map([[host.properties['@id'], { entrance }]]);
  const hit = search(buildIndex(data), host.properties.name)[0];
  assert.deepEqual(hit.coordinates, entrance);
});

test('an entrance far from its building is rejected as a typo', () => {
  const data = load();
  const host = data.buildings.features.find(f => f.properties.name);
  data.places = new Map([[host.properties['@id'], { entrance: [79.5, 17.9] }]]);
  const hit = search(buildIndex(data), host.properties.name)[0];
  assert.deepEqual(hit.coordinates, centroid(host.geometry));
});

test('unnamed washrooms and cycle parking are still findable', () => {
  const data = load();
  const before = buildIndex(data).filter(e => e.amenity === 'bicycle_parking').length;
  assert.ok(before > 0, 'unnamed bicycle parking was dropped from the index');
  const hits = search(buildIndex(data), 'cycle parking');
  assert.ok(hits.length, 'generic name is not searchable');
});

test('a generic entry is marked as unnamed so the UI can say so', () => {
  const entry = buildIndex(load()).find(e => e.amenity === 'bicycle_parking' && e.unnamed);
  assert.ok(entry, 'no unnamed entry carries the flag');
  assert.equal(entry.name, 'Cycle parking');
});

test('room destinations name the surveyed floor using campus numbering', () => {
  assert.equal(floorLabel(0), 'Ground floor');
  assert.equal(floorLabel(1), 'First floor');
  assert.equal(floorLabel(2), 'Second floor');
  assert.equal(destinationLabel({ kind: 'room', name: 'Seminal Hall (E&TC)', floor: 1 }),
    'Seminal Hall (E&TC) · First floor');
  assert.equal(destinationLabel({ kind: 'building', name: 'Main Building' }), 'Main Building');
});

test('an unnamed pitch is findable by its sport', () => {
  const pitch = {
    type: 'Feature',
    properties: { '@id': 'way/1', leisure: 'pitch', sport: 'volleyball' },
    geometry: { type: 'Polygon', coordinates: [[[79.53, 17.984], [79.5301, 17.984],
                                                [79.5301, 17.9841], [79.53, 17.984]]] }
  };
  const data = {
    buildings: { type: 'FeatureCollection', features: [pitch] },
    amenities: { type: 'FeatureCollection', features: [] },
    features: { type: 'FeatureCollection', features: [] },
    rooms: [], places: new Map(), categories: {}
  };
  const [hit] = buildIndex(data);
  assert.equal(hit.name, 'Volleyball court');
  assert.equal(hit.category, 'sports');
  assert.equal(hit.unnamed, true, 'a derived name should still count as unnamed');
});

test('a named court keeps its own name rather than the sport', () => {
  const pitch = {
    type: 'Feature',
    properties: { '@id': 'way/2', leisure: 'pitch', sport: 'tennis', name: 'Lawn Tennis' },
    geometry: { type: 'Polygon', coordinates: [[[79.53, 17.984], [79.5301, 17.984],
                                                [79.5301, 17.9841], [79.53, 17.984]]] }
  };
  const data = {
    buildings: { type: 'FeatureCollection', features: [pitch] },
    amenities: { type: 'FeatureCollection', features: [] },
    features: { type: 'FeatureCollection', features: [] },
    rooms: [], places: new Map(), categories: {}
  };
  assert.equal(buildIndex(data)[0].name, 'Lawn Tennis');
});

test('a multi valued sport takes the first', () => {
  const pitch = {
    type: 'Feature',
    properties: { '@id': 'way/3', leisure: 'sports_centre', sport: 'table_tennis;chess' },
    geometry: { type: 'Polygon', coordinates: [[[79.53, 17.984], [79.5301, 17.984],
                                                [79.5301, 17.9841], [79.53, 17.984]]] }
  };
  const data = {
    buildings: { type: 'FeatureCollection', features: [pitch] },
    amenities: { type: 'FeatureCollection', features: [] },
    features: { type: 'FeatureCollection', features: [] },
    rooms: [], places: new Map(), categories: {}
  };
  assert.equal(buildIndex(data)[0].name, 'Table tennis');
});

test('a room with its own point is pinned there, not at the building centre', () => {
  const host = {
    type: 'Feature', properties: { '@id': 'way/1', name: 'Block' },
    geometry: { type: 'Polygon', coordinates: [[[79.53, 17.984], [79.531, 17.984],
                                                [79.531, 17.985], [79.53, 17.985], [79.53, 17.984]]] }
  };
  const data = {
    buildings: { type: 'FeatureCollection', features: [host] },
    amenities: { type: 'FeatureCollection', features: [] },
    features: { type: 'FeatureCollection', features: [] },
    places: new Map(), categories: {},
    rooms: [{ anchor: 'way/1', floor: 1, kind: 'cabin', name: 'Faculty Cabin',
              at: [79.5305, 17.9845] }]
  };
  const room = buildIndex(data).find(e => e.kind === 'room');
  assert.deepEqual(room.coordinates, [79.5305, 17.9845]);
  assert.equal(room.floor, 1);
});

test('a room without a point still falls back to the building centre', () => {
  const host = {
    type: 'Feature', properties: { '@id': 'way/1', name: 'Block' },
    geometry: { type: 'Polygon', coordinates: [[[79.53, 17.984], [79.531, 17.984],
                                                [79.531, 17.985], [79.53, 17.985], [79.53, 17.984]]] }
  };
  const data = {
    buildings: { type: 'FeatureCollection', features: [host] },
    amenities: { type: 'FeatureCollection', features: [] },
    features: { type: 'FeatureCollection', features: [] },
    places: new Map(), categories: {},
    rooms: [{ anchor: 'way/1', floor: 0, kind: 'lab', name: 'Old Record' }]
  };
  const room = buildIndex(data).find(e => e.kind === 'room');
  assert.ok(room.coordinates.every(Number.isFinite), 'no usable coordinate');
});

test('a single word typo and transposition match, but short acronyms do not fuzz', () => {
  const index = [{ name: 'Central Library', alt: [] }, { name: 'CSE', alt: [] }];
  assert.equal(search(index, 'libary')[0].name, 'Central Library');
  assert.equal(search(index, 'libar ry').length, 0);
  assert.equal(search(index, 'librayr')[0].name, 'Central Library');
  assert.equal(search(index, 'csa').length, 0);
});

test('all query words must match across room and building fields', () => {
  const index = [{ name: 'Faculty Cabin', room: '204', alt: ['204'], within: 'Electrical Engineering', floor: 2 }];
  assert.equal(search(index, 'electrical 204').length, 1);
  assert.equal(search(index, 'electrical 205').length, 0);
  assert.equal(search(index, '04').length, 0);
});

test('emails are exact identifiers and never typo corrected', () => {
  const index = [{ name: 'Faculty Cabin', email: 'faculty@nitw.ac.in', alt: [] }];
  assert.equal(search(index, 'faculty@nitw.ac.in').length, 1);
  assert.equal(search(index, 'facult@nitw.ac.in').length, 0);
});

test('number-only rooms are searchable, while demo records are excluded', () => {
  const data = load();
  const anchor = data.buildings.features.find(f => f.properties.name).properties['@id'];
  data.rooms = [{ anchor, floor: 1, room: '204', kind: 'cabin' },
    { anchor, floor: 2, name: 'Invented Cabin', note: 'PLACEHOLDER - invented for a demo' }];
  const index = buildIndex(data);
  assert.equal(search(index, '204')[0].name, 'Room 204');
  assert.equal(search(index, 'invented').length, 0);
});

test('department initials are derived from the name, and explicit aliases are searchable', () => {
  const data = load();
  const host = data.buildings.features.find(f => f.properties.name);
  // Initials no real campus building has, so the fixture cannot collide with the
  // actual CSE department.
  host.properties.name = 'Department of Quantum Widget Engineering';
  data.places.set(host.properties['@id'], { aliases: ['Computing block'] });
  const index = buildIndex(data);
  assert.equal(search(index, 'qwe')[0].anchor, host.properties['@id']);
  assert.equal(search(index, 'computing')[0].anchor, host.properties['@id']);
});

test('numeric tokens stay exact inside multi-word names', () => {
  const index = [{ name: 'Electrical Room 2045', alt: [] }];
  assert.equal(search(index, 'Electrical Room 204').length, 0);
  assert.equal(search(index, 'Electrical Room 2045').length, 1);
});

test('a department is found by its initials even when OSM misspells "department"', () => {
  // The real CSE building is tagged "Computer Science and Engineering Departmant".
  const hits = search(buildIndex(load()), 'cse', 3);
  assert.match(hits[0]?.name ?? '', /Computer Science and Engineering/);
});

test('an amenity is found by what it is, not only by its name', () => {
  const index = buildIndex(load());
  // The campus ATM is named after its bank, and the clinic is called a dispensary.
  assert.ok(search(index, 'atm', 5).some(h => h.amenity === 'atm'), 'atm');
  assert.ok(search(index, 'clinic', 5).some(h => h.amenity === 'clinic'), 'clinic');
});

function withCabins() {
  const data = load();
  const host = data.buildings.features.find(f => f.properties.building && f.properties.name);
  const anchor = host.properties['@id'];
  data.rooms = [
    { anchor, floor: 1, kind: 'cluster', name: 'Cluster B', cabins: [
      { room: 'C-11', teacher: 'Dr. A. Rao', wall: 'left' }, { room: 'C-12', teacher: 'Dr. R. Kumar', wall: 'left' },
      { room: 'C-14', wall: 'right' }, { wall: 'back' }] },
    { anchor, floor: 1, kind: 'cabin', room: 'C-20', teacher: 'Prof. K. V. Rao' }];
  return { index: buildIndex(data), host };
}

test('cabins are found by teacher, with or without initials', () => {
  const { index } = withCabins();
  const kumar = search(index, 'kumar')[0];
  assert.equal(kumar.teacher, 'Dr. R. Kumar');
  assert.equal(kumar.cabin, 1);
  assert.equal(kumar.record.name, 'Cluster B');
  assert.equal(search(index, 'r kumar')[0].teacher, 'Dr. R. Kumar');
  assert.equal(search(index, 'k v rao')[0].teacher, 'Prof. K. V. Rao');
  const raos = search(index, 'rao').filter(e => e.teacher).map(e => e.teacher).sort();
  assert.deepEqual(raos, ['Dr. A. Rao', 'Prof. K. V. Rao']);
});

test('cabins are found by number and clusters by name', () => {
  const { index } = withCabins();
  assert.equal(search(index, 'C-12')[0].cabin, 1);
  assert.equal(search(index, 'C-14')[0].name, 'Cabin C-14');
  const cluster = search(index, 'cluster b')[0];
  assert.equal(cluster.name, 'Cluster B');
  assert.equal(cluster.cabin, null);
});

test('cabins not filled in yet are not search results', () => {
  const { index } = withCabins();
  assert.equal(index.filter(e => e.record?.kind === 'cluster').length, 4);
  assert.ok(index.every(e => !/undefined/.test(e.name)));
});

test('titles alone never match a teacher', () => {
  const { index } = withCabins();
  assert.equal(search(index, 'dr').filter(e => e.teacher).length, 0);
  assert.equal(search(index, 'prof').filter(e => e.teacher).length, 0);
});

test('cabin results say where the cabin is', () => {
  const { index, host } = withCabins();
  assert.equal(resultContext(search(index, 'kumar')[0]),
    `${host.properties.name} · First floor · Cluster B · Cabin C-12`);
  assert.equal(resultContext(search(index, 'k v rao')[0]), `${host.properties.name} · First floor · Cabin C-20`);
});

test('a full name with its title still finds the teacher', () => {
  const { index } = withCabins();
  assert.equal(search(index, 'Dr. R. Kumar')[0].teacher, 'Dr. R. Kumar');
  assert.equal(search(index, 'prof k v rao')[0].teacher, 'Prof. K. V. Rao');
});
