import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyChanges, checkChanges, identity } from '../js/survey-changes.js';

// The same cases as backend/tests/test_changes.py, so the preview applies changes the way approval will.
const point = (id, props = {}) => ({ type: 'Feature', geometry: { type: 'Point', coordinates: [79.53, 17.98] },
  properties: { id, ...props } });
const GEO = new Set(['features.json', 'paths.json']);
const CASES = {
  'places.json': [{ anchor: 'way/1', popular: 2 }, { anchor: 'way/1', category: 'blocks' }, { anchor: 'way/2' }],
  'tags.json': [{ anchor: 'way/1', tags: { name: 'A' } }, { anchor: 'way/1', tags: { name: 'B' } }, { anchor: 'way/2', tags: {} }],
  'rooms.json': [{ anchor: 'way/1', floor: 1, kind: 'lab', room: '101' },
    { anchor: 'way/1', floor: 1, kind: 'lab', room: '101', name: 'Lab' },
    { anchor: 'way/1', floor: 2, kind: 'lab', room: '101' }],
  'construction.json': [{ id: 'con-1', anchor: 'way/1', since: '2026-01-01' },
    { id: 'con-1', anchor: 'way/1', since: '2026-01-01', until: '2026-12-01' },
    { id: 'con-2', anchor: 'way/1', since: '2026-02-01' }],
  'features.json': [point('bp-1', { amenity: 'bench' }), point('bp-1', { capacity: 4 }), point('bp-2')],
  'paths.json': [point('path-1', { highway: 'footway' }), point('path-1', { access: 'daytime' }), point('path-2')]
};

for (const [file, [old, edit, added]] of Object.entries(CASES)) {
  test(`${file}: the same identity is an edit that keeps old fields, anything else is an add`, () => {
    const blob = GEO.has(file) ? { type: 'FeatureCollection', features: [old] } : [old];
    const curated = { [file]: blob };
    const { ops } = applyChanges(curated, [{ file, record: edit }, { file, record: added }]);
    assert.deepEqual(ops, ['edit', 'add']);
    const rows = GEO.has(file) ? curated[file].features : curated[file];
    assert.equal(rows.length, 2);
    assert.deepEqual(rows[1], added);
    const props = r => (GEO.has(file) ? r.properties : r);
    assert.deepEqual(props(rows[0]), { ...props(old), ...props(edit) });
  });
}

test('the old record is not changed in place', () => {
  const old = { anchor: 'way/1', popular: 2 };
  applyChanges({ 'places.json': [old] }, [{ file: 'places.json', record: { anchor: 'way/1', category: 'blocks' } }]);
  assert.deepEqual(old, { anchor: 'way/1', popular: 2 });
});

test('rooms without a number are always added', () => {
  const washroom = { anchor: 'way/1', floor: 0, kind: 'washroom' };
  const curated = { 'rooms.json': [{ ...washroom }] };
  assert.deepEqual(applyChanges(curated, [{ file: 'rooms.json', record: washroom }]).ops, ['add']);
  assert.equal(curated['rooms.json'].length, 2);
  assert.equal(identity('rooms.json', washroom), null);
});

test('clusters match by name on a floor', () => {
  const cluster = { anchor: 'way/1', floor: 1, kind: 'cluster', name: 'B', cabins: [{ wall: 'left' }] };
  const curated = { 'rooms.json': [cluster] };
  const moved = { ...cluster, cabins: [{ wall: 'front' }] };
  const { ops } = applyChanges(curated, [{ file: 'rooms.json', record: moved }, { file: 'rooms.json', record: { ...cluster, floor: 2 } }]);
  assert.deepEqual(ops, ['edit', 'add']);
  assert.deepEqual(curated['rooms.json'][0].cabins, [{ wall: 'front' }]);
});

test('ids the server assigned make a later survey an edit', () => {
  const curated = {};
  applyChanges(curated, [{ file: 'paths.json', record: point('path-7f3a', { highway: 'footway' }) }]);
  assert.equal(curated['paths.json'].type, 'FeatureCollection');
  const { ops } = applyChanges(curated, [{ file: 'paths.json', record: point('path-7f3a', { access: 'daytime' }) }]);
  assert.deepEqual(ops, ['edit']);
  assert.deepEqual(curated['paths.json'].features[0].properties, { id: 'path-7f3a', highway: 'footway', access: 'daytime' });
});

test('only well-formed change lists are accepted', () => {
  assert.deepEqual(checkChanges([{ file: 'rooms.json', op: 'add', record: { anchor: 'way/1' } }]),
    [{ file: 'rooms.json', record: { anchor: 'way/1' } }]);
  // A reviewer can remove every change; the preview then shows the map as it is.
  assert.deepEqual(checkChanges([]), []);
  for (const bad of [null, 'x', {}, [{ file: 'events.json', record: {} }], [{ file: 'rooms.json', record: [] }],
    [{ file: 'paths.json', record: { type: 'Feature' } }], [{ file: '__proto__', record: {} }],
    Array.from({ length: 501 }, () => ({ file: 'places.json', record: { anchor: 'way/1' } }))]) {
    assert.equal(checkChanges(bad), null, JSON.stringify(bad)?.slice(0, 60));
  }
});
