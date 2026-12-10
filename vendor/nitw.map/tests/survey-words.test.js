import { test } from 'node:test';
import assert from 'node:assert/strict';
import { describe, floorName, markLabel } from '../js/survey-words.js';
import { floorLabel } from '../js/search.js';

const CATEGORIES = { academic: 'Academic', library: 'Library' };
const line = change => {
  const d = describe(change, CATEGORIES);
  return [d.heading, d.what, ...d.details].filter(Boolean).join(' · ');
};
const add = (file, record, building) => ({ file, op: 'add', opFrom: 'main', record, before: null, after: record, building });

test('floors are named the way the map names them', () => {
  for (let n = 0; n < 8; n++) assert.equal(floorName(n), floorLabel(n));
  assert.equal(floorName(undefined), null);
});

test('rooms, cabins and clusters read in plain words', () => {
  assert.equal(line(add('rooms.json', { anchor: 'way/1', floor: 0, kind: 'seminar', room: '101', name: 'Raman Hall' },
    'Seminar Hall Complex')), 'New room · Room 101 "Raman Hall" · Seminar hall · Seminar Hall Complex, ground floor');
  assert.equal(line(add('rooms.json', { anchor: 'way/1', floor: 1, kind: 'cabin', room: 'C-20', teacher: 'Prof. K. V. Rao' },
    'NITW Auditorium')), 'New cabin · C-20 · Prof. K. V. Rao · NITW Auditorium, first floor');
  assert.equal(line(add('rooms.json', { anchor: 'way/1', floor: 2, kind: 'washroom' }, 'Main Building')),
    'New room · Washroom · Main Building, second floor');
  const cluster = { anchor: 'way/1', floor: 1, kind: 'cluster', name: 'Cluster B',
    cabins: [{ room: 'C-1', teacher: 'Dr. A', wall: 'left' }, { wall: 'front' }] };
  assert.equal(line(add('rooms.json', cluster, 'NITW Auditorium')),
    'New cabin cluster · Cluster B · NITW Auditorium, first floor · 2 cabins');
  assert.deepEqual(describe(add('rooms.json', cluster, 'NITW Auditorium'), CATEGORIES).cabins, cluster.cabins);
});

test('an edit lists what changes, before and after', () => {
  const before = { anchor: 'relation/1', category: 'academic', popular: 4, levels: 2 };
  const record = { anchor: 'relation/1', category: 'library', levels: 3, short_name: 'CL',
    entrances: [[79.5, 17.9], [79.6, 17.9]], note: 'Open till 11 pm' };
  const d = describe({ file: 'places.json', op: 'edit', opFrom: 'main', record, before, after: { ...before, ...record },
    building: 'Central Library' }, CATEGORIES);
  assert.equal([d.heading, d.what].join(' · '), 'Edit building · Central Library');
  assert.deepEqual(d.details, [], 'the before and after list says it already');
  assert.deepEqual(d.fields, [
    { label: 'Category', before: 'Academic', after: 'Library' }, { label: 'Floors', before: '2', after: '3' },
    { label: 'Short name', before: '—', after: 'CL' }, { label: 'Gates', before: '—', after: '2' },
    { label: 'Note', before: '—', after: 'Open till 11 pm' }]);
  const same = describe({ file: 'places.json', op: 'edit', opFrom: 'main', record: before, before, after: before,
    building: 'Central Library' }, CATEGORIES);
  assert.deepEqual(same.fields, []);
});

test('without GitHub it says it cannot tell new from edit', () => {
  const d = describe({ ...add('places.json', { anchor: 'way/1', category: 'academic' }, 'Main Building'), op: 'edit',
    opFrom: 'sent' }, CATEGORIES);
  assert.equal(d.heading, 'Building');
  assert.equal(d.opNote, "New or edit: can't check GitHub right now");
  assert.equal(line(add('places.json', { anchor: 'node/1', category: 'academic', levels: 1 }, 'Gate')),
    'New place · Gate · Academic · 1 floor');
});

test('paths, features and works', () => {
  const path = { type: 'Feature', geometry: { type: 'LineString', coordinates: [[79.53, 17.98], [79.53, 17.98108]] },
    properties: { highway: 'footway', access: 'open' } };
  assert.equal(line(add('paths.json', path)), 'New path · footway · open · about 120 m');
  const parking = { type: 'Feature', geometry: { type: 'Point', coordinates: [79.53, 17.98] },
    properties: { id: 'bicycle_parking-1', amenity: 'bicycle_parking', capacity: 40, covered: true } };
  assert.equal(line(add('features.json', parking)), 'New cycle parking · capacity 40 · covered');
  assert.equal(markLabel('features.json', parking), 'Cycle parking');
  assert.equal(line(add('construction.json', { id: 'con-1', anchor: 'way/1', since: '2026-11-03', until: '2027-03-01' },
    'Main Building')), 'New construction · Main Building · since 3 Nov 2026 · until 1 Mar 2027');
  assert.equal(markLabel('rooms.json', { kind: 'seminar', room: '101', name: 'Raman Hall' }), 'Room 101 "Raman Hall"');
  assert.equal(markLabel('rooms.json', { kind: 'cluster', name: 'Cluster B', cabins: [] }), 'Cluster B');
});

test('notes come separately, and odd values do not throw', () => {
  const d = describe(add('rooms.json', { anchor: 'way/1', floor: 0, kind: 'lab', name: 'Lab', note: 'Behind the stairs' },
    'Main Building'), CATEGORIES);
  assert.equal(d.note, 'Behind the stairs');
  assert.ok(describe(add('rooms.json', { kind: 'cluster', cabins: 'x' }), CATEGORIES).heading);
  assert.ok(describe(add('features.json', { type: 'Feature', properties: {} }), CATEGORIES).heading);
});

test('a stall reads with its name and fest dates', () => {
  const stall = { type: 'Feature', geometry: { type: 'Point', coordinates: [79.53, 17.98] },
    properties: { id: 'stall-1', amenity: 'stall', name: 'Robotics', since: '2026-10-25', until: '2026-10-26' } };
  assert.equal(line(add('features.json', stall)), 'New stall · "Robotics" · 25 Oct 2026 to 26 Oct 2026');
  const later = { ...stall, properties: { ...stall.properties, until: '2026-10-27' } };
  const fields = describe({ file: 'features.json', op: 'edit', opFrom: 'main', record: later, before: stall, after: later }).fields;
  assert.deepEqual(fields, [{ label: 'Until', before: '26 Oct 2026', after: '27 Oct 2026' }]);
});
