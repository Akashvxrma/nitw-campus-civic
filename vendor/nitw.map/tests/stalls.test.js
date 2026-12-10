import test from 'node:test';
import assert from 'node:assert/strict';
import { campusDay, stallOpen, shownFeatures, featureKind, featureLabel, stallDates, nearestBuilding, findStall, stallNumbers }
  from '../js/stalls.js';

const stall = { id: 'poi-1', amenity: 'stall', name: 'Stall 1', since: '2026-10-25', until: '2026-10-26' };
const square = (x, y, d = 0.0001) => ({ type: 'Polygon',
  coordinates: [[[x, y], [x + d, y], [x + d, y + d], [x, y + d], [x, y]]] });
const collection = (...features) => ({ type: 'FeatureCollection', features });
const feature = (properties, geometry = square(79.53, 17.98)) => ({ type: 'Feature', geometry, properties });

test('the campus day is the date in India, whatever the clock zone', () => {
  assert.equal(campusDay(new Date('2026-10-24T18:29:59Z')), '2026-10-24');
  assert.equal(campusDay(new Date('2026-10-24T18:30:00Z')), '2026-10-25');
});

test('a stall shows from midnight IST on its first day to the last minute of its last', () => {
  assert.equal(stallOpen(stall, new Date('2026-10-24T23:59:00+05:30')), false);
  assert.equal(stallOpen(stall, new Date('2026-10-25T00:00:00+05:30')), true);
  assert.equal(stallOpen(stall, new Date('2026-10-26T23:59:59+05:30')), true);
  assert.equal(stallOpen(stall, new Date('2026-10-27T00:00:00+05:30')), false);
  assert.equal(stallOpen({ ...stall, until: undefined }, new Date('2026-10-25T12:00:00+05:30')), false);
  assert.equal(stallOpen({ id: 'bench-1', amenity: 'bench' }, new Date('2026-10-25T12:00:00+05:30')), false);
});

test('the map shows every feature except stalls outside their dates', () => {
  const bench = feature({ id: 'bench-1', amenity: 'bench' });
  const old = feature({ ...stall, id: 'poi-2', since: '2026-10-01', until: '2026-10-02' });
  const shown = shownFeatures(collection(bench, feature(stall), old), new Date('2026-10-25T10:00:00+05:30'));
  assert.deepEqual(shown.map(f => f.properties.id), ['bench-1', 'poi-1']);
  assert.equal(findStall(collection(feature(stall), old), 'poi-2', new Date('2026-10-25T10:00:00+05:30')), null);
  assert.equal(findStall(collection(feature(stall), old), 'poi-1', new Date('2026-10-25T10:00:00+05:30')).properties.id, 'poi-1');
  assert.equal(findStall(collection(bench), 'bench-1', new Date('2026-10-25T10:00:00+05:30')), null);
});

test('a feature is named and described in plain words', () => {
  assert.equal(featureKind(stall), 'Stall');
  assert.equal(featureKind({ amenity: 'bicycle_parking' }), 'Cycle parking');
  assert.equal(featureKind({ amenity: 'water_cooler' }), 'Water cooler');
  assert.equal(featureKind({ category: 'blocks' }, { blocks: { label: 'Blocks' } }), 'Blocks');
  assert.equal(featureKind({}), 'Campus feature');
  assert.equal(featureLabel(stall), 'Stall 1');
  assert.equal(featureLabel({ amenity: 'bench' }), 'Bench');
});

test('stall dates read as a short range', () => {
  assert.equal(stallDates(stall), '25–26 Oct');
  assert.equal(stallDates({ ...stall, until: '2026-10-25' }), '25 Oct');
  assert.equal(stallDates({ ...stall, until: '2026-11-02' }), '25 Oct – 2 Nov');
  assert.equal(stallDates({ amenity: 'bench' }), null);
});

test('a stall is placed near the closest named building', () => {
  const buildings = collection(
    feature({ '@id': 'way/1', name: 'ALC', building: 'yes' }, square(79.5302, 17.98)),
    feature({ '@id': 'way/2', name: 'Far Block', building: 'yes' }, square(79.536, 17.988)),
    feature({ '@id': 'way/3', building: 'yes' }, square(79.53, 17.9801)));
  assert.equal(nearestBuilding(square(79.53, 17.98), buildings), 'ALC');
  assert.equal(nearestBuilding(square(79.60, 17.90), buildings), null);
});

test('an event\'s room names the stalls it spreads over', () => {
  assert.deepEqual(stallNumbers('Stall 4'), [4]);
  assert.deepEqual(stallNumbers('Stalls 1 to 3'), [1, 2, 3]);
  assert.deepEqual(stallNumbers('Stalls 20 and 21'), [20, 21]);
  assert.deepEqual(stallNumbers('Seminar Hall 2'), []);
  assert.deepEqual(stallNumbers(undefined), []);
});
