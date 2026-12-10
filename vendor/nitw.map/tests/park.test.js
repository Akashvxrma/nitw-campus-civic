import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildGraph } from '../js/graph.js';
import { findRoute } from '../js/route.js';
import { LOT_M, nearestLot, parkingLots, planTrip, wayNameAt } from '../js/park.js';

const way = (coords, properties) => ({
  type: 'Feature', properties, geometry: { type: 'LineString', coordinates: coords }
});
const area = (centre, properties) => {
  const [x, y] = centre, d = 0.0002;
  return { type: 'Feature', properties, geometry: { type: 'Polygon',
    coordinates: [[[x - d, y - d], [x + d, y - d], [x + d, y + d], [x - d, y + d], [x - d, y - d]]] } };
};
const fc = features => ({ type: 'FeatureCollection', features });

// A drivable road running east-west, with a footway branching 167 m north to a
// building a car cannot reach.
const ROAD = [[79.530, 17.983], [79.531, 17.983], [79.532, 17.983]];
const JUNCTION = [79.531, 17.983];
const B_OFF_ROAD = [79.531, 17.9845];
const B_ON_ROAD = [79.532, 17.983];
const A = [79.530, 17.983];

const roads = fc([
  way(ROAD, { highway: 'service', name: 'Food Street' }),
  way([JUNCTION, B_OFF_ROAD], { highway: 'footway' })
]);
const withLot = fc([area([79.5312, 17.9832], { amenity: 'parking', name: 'Block Car Park' })]);

const graphs = () => ({
  drive: buildGraph([roads], { profile: 'drive', hour: 12 }),
  walk: buildGraph([roads], { profile: 'walk', hour: 12 })
});

test('parkingLots picks the amenity that matches the mode', () => {
  const lots = fc([
    area([79.5312, 17.9832], { amenity: 'parking', name: 'Cars' }),
    area([79.5315, 17.9832], { amenity: 'bicycle_parking' }),
    area([79.5318, 17.9832], { amenity: 'cafe', name: 'Not parking' })
  ]);
  assert.deepEqual(parkingLots([lots], 'drive').map(l => l.name), ['Cars']);
  assert.deepEqual(parkingLots([lots], 'cycle').map(l => l.name), [null]);
  assert.deepEqual(parkingLots([lots], 'walk'), []);
});

test('nearestLot ignores anything past the radius', () => {
  const lots = parkingLots([withLot], 'drive');
  assert.equal(nearestLot(lots, JUNCTION)?.name, 'Block Car Park');
  assert.equal(nearestLot(lots, JUNCTION, 5), null);
});

test('a destination on the road is one leg, not two', () => {
  const { drive, walk } = graphs();
  const trip = planTrip({ profile: 'drive', vehicle: drive, walk, from: A, to: B_ON_ROAD });
  assert.equal(trip.legs.length, 1);
  assert.equal(trip.park, null);
});

test('a destination off the road splits into drive then walk', () => {
  const { drive, walk } = graphs();
  const trip = planTrip({ profile: 'drive', vehicle: drive, walk, from: A, to: B_OFF_ROAD,
                          lots: parkingLots([withLot], 'drive') });
  assert.equal(trip.legs.length, 2);
  assert.deepEqual(trip.legs.map(l => l.mode), ['drive', 'walk']);
  assert.equal(trip.park.name, 'Block Car Park');
});

test('the walk leg starts exactly where the vehicle leg stops', () => {
  const { drive, walk } = graphs();
  const trip = planTrip({ profile: 'drive', vehicle: drive, walk, from: A, to: B_OFF_ROAD,
                          lots: parkingLots([withLot], 'drive') });
  const [ride, stroll] = trip.legs.map(l => l.route.coordinates);
  assert.deepEqual(stroll[0], ride[ride.length - 1]);
});

test('with no lot nearby the split still happens, at the last drivable point', () => {
  const { drive, walk } = graphs();
  const trip = planTrip({ profile: 'drive', vehicle: drive, walk, from: A, to: B_OFF_ROAD,
                          lots: [], ways: [roads] });
  assert.equal(trip.legs.length, 2);
  assert.equal(trip.park.name, null);
  assert.equal(trip.park.road, 'Food Street', 'should name the way it parks on');
});

test('walking is never split', () => {
  const { walk } = graphs();
  const trip = planTrip({ profile: 'walk', vehicle: walk, walk, from: A, to: B_OFF_ROAD,
                          lots: parkingLots([withLot], 'drive') });
  assert.equal(trip.legs.length, 1);
});

test('trip distance and time are the sum of the legs', () => {
  const { drive, walk } = graphs();
  const trip = planTrip({ profile: 'drive', vehicle: drive, walk, from: A, to: B_OFF_ROAD,
                          lots: parkingLots([withLot], 'drive') });
  const sum = trip.legs.reduce((s, l) => s + l.route.distance, 0);
  assert.ok(Math.abs(trip.distance - sum) < 0.001);
  assert.equal(trip.minutes, trip.legs.reduce((s, l) => s + l.route.minutes, 0));
});

test('wayNameAt only answers for a way that is actually underfoot', () => {
  assert.equal(wayNameAt([roads], JUNCTION), 'Food Street');
  assert.equal(wayNameAt([roads], [79.540, 17.990]), null);
});

test('each mode now reports its own speed, not walking pace', () => {
  const g = buildGraph([roads], { profile: 'walk', hour: 12 });
  const slow = findRoute(g, A, B_ON_ROAD, 'walk');
  const fast = findRoute(g, A, B_ON_ROAD, 'drive');
  assert.equal(slow.distance, fast.distance);
  assert.ok(slow.minutes > fast.minutes, `${slow.minutes} vs ${fast.minutes}`);
});

test('plans a real drive across campus without inventing a leg', () => {
  const load = p => JSON.parse(readFileSync(p, 'utf8'));
  const collections = [load('data/raw/roads.json'), load('data/curated/paths.json')];
  const buildings = load('data/raw/buildings.json');
  const vehicle = buildGraph(collections, { profile: 'drive', hour: 12 });
  const walkGraph = buildGraph(collections, { profile: 'walk', hour: 12 });
  const lots = parkingLots([buildings, load('data/raw/amenities.json')], 'drive');
  assert.ok(lots.length >= 2, `expected the surveyed car parks, got ${lots.length}`);

  const nodes = [...vehicle.coords.values()];
  const trip = planTrip({ profile: 'drive', vehicle, walk: walkGraph,
                          from: nodes[0], to: nodes[nodes.length - 1], lots, ways: collections });
  assert.ok(trip, 'no plan for a drive between two drivable nodes');
  assert.equal(trip.legs.length, 1, 'two drivable ends should not need parking');
});

test('splits even when the vehicle network never reaches B at all', () => {
  // Two service roads with no link between them, and a footway running from the
  // first out to B beside the second. A car snaps B onto the far road, so
  // findRoute has nowhere to go: the components are genuinely disjoint.
  const B = [79.53425, 17.98605];
  const island = fc([
    way([[79.530, 17.983], [79.531, 17.983]], { highway: 'service' }),
    way([[79.5340, 17.9860], [79.5345, 17.9860]], { highway: 'service' }),
    way([[79.531, 17.983], [79.5325, 17.9850], B], { highway: 'footway' })
  ]);
  const vehicle = buildGraph([island], { profile: 'drive', hour: 12 });
  const walkGraph = buildGraph([island], { profile: 'walk', hour: 12 });
  assert.equal(findRoute(vehicle, A, B, 'drive'), null, 'fixture should be undrivable');

  const trip = planTrip({ profile: 'drive', vehicle, walk: walkGraph, from: A, to: B, ways: [island] });
  assert.equal(trip.legs.length, 2, 'should ride as far as it can, then walk');
  assert.equal(trip.legs[1].mode, 'walk');
  const [ride, stroll] = trip.legs.map(l => l.route.coordinates);
  assert.deepEqual(stroll[0], ride[ride.length - 1], 'legs must meet');
  assert.deepEqual(stroll[stroll.length - 1], B, 'the walk must actually arrive');
});

test('falls back to the plain route when no walk leg is possible either', () => {
  // Nothing joins the road to the island, on any mode. There is no honest split
  // to offer, so the plan stays a single leg rather than inventing a walk.
  const marooned = fc([
    way([[79.530, 17.983], [79.531, 17.983]], { highway: 'service' }),
    way([[79.560, 17.999], [79.561, 17.999]], { highway: 'footway' })
  ]);
  const vehicle = buildGraph([marooned], { profile: 'drive', hour: 12 });
  const walkGraph = buildGraph([marooned], { profile: 'walk', hour: 12 });
  const trip = planTrip({ profile: 'drive', vehicle, walk: walkGraph, from: A, to: [79.5605, 17.9995] });
  assert.equal(trip.legs.length, 1);
  assert.equal(trip.park, null);
});


test('hostel to library cycling avoids the indoor detour', () => {
  const load = p => JSON.parse(readFileSync(p, 'utf8'));
  const ways = [load('data/raw/roads.json'), load('data/curated/paths.json')];
  const walk = buildGraph(ways, { profile: 'walk', hour: 12 });
  const cycle = buildGraph(ways, { profile: 'cycle', hour: 12 });
  const trip = planTrip({ profile: 'cycle', vehicle: cycle, walk,
    from: [79.5358303, 17.9838122], to: [79.5303863, 17.9844203], ways,
    lots: parkingLots([load('data/raw/buildings.json'), load('data/raw/amenities.json')], 'cycle') });
  assert.ok(trip);
  assert.ok(trip.distance < 1100, `unnecessary detour: ${trip.distance} m`);
});

test('chooses a shorter complete trip over the closest road endpoint', () => {
  const from = [79.530, 17.983], early = [79.531, 17.983], close = [79.532, 17.984];
  const to = [79.532, 17.9845];
  const ways = [fc([
    way([from, early, [79.537, 17.983], [79.537, 17.984], close], { highway: 'service' }),
    way([early, to], { highway: 'footway' }),
    way([close, to], { highway: 'footway' })
  ])];
  const result = planTrip({ profile: 'drive', vehicle: buildGraph(ways, { profile: 'drive' }),
    walk: buildGraph(ways, { profile: 'walk' }), from, to, ways });
  assert.ok(result.distance < 400, `unnecessary drive around the block: ${result.distance}`);
  assert.equal(result.park.verified, false);
});

test('mapped parking is distinguished from an unverified transfer', () => {
  const { drive, walk } = graphs();
  const result = planTrip({ profile: 'drive', vehicle: drive, walk, from: A, to: B_OFF_ROAD,
    lots: parkingLots([withLot], 'drive') });
  assert.equal(result.park.verified, true);
});

test('a leg never repeats the vertex it parks on', () => {
  const { drive, walk } = graphs();
  const trip = planTrip({ profile: 'drive', vehicle: drive, walk, from: A, to: B_OFF_ROAD });
  for (const leg of trip.legs) {
    const c = leg.route.coordinates;
    for (let i = 1; i < c.length; i++) {
      assert.notDeepEqual(c[i], c[i - 1], `${leg.mode} leg repeats ${c[i]} at ${i}`);
    }
  }
});

test('journey timing uses the same speeds as the router', async () => {
  const { SPEED_MS } = await import('../js/route.js');
  assert.deepEqual(SPEED_MS, { walk: 1.35, cycle: 4.2, drive: 6.9 });
  const source = readFileSync('js/park.js', 'utf8');
  assert.doesNotMatch(source, /4\.2|6\.9|1\.35/, 'park.js keeps its own copy of the speeds');
});
