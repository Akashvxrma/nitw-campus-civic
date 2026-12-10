import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildGraph, components, key, metres } from '../js/graph.js';
import { findRoute } from '../js/route.js';

const line = (coords, props = {}) => ({
  type: 'Feature',
  geometry: { type: 'LineString', coordinates: coords },
  properties: { highway: 'footway', ...props }
});
const fc = features => ({ type: 'FeatureCollection', features });

test('key is stable and distinguishes nearby coordinates', () => {
  assert.equal(key([79.53, 17.98]), key([79.53, 17.98]));
  assert.notEqual(key([79.53, 17.98]), key([79.53, 17.9801]));
});

test('metres matches a known separation', () => {
  assert.ok(Math.abs(metres([79.53, 17.983], [79.53, 17.984]) - 111) < 2);
});

test('shared endpoints join two ways into one component', () => {
  const g = buildGraph([fc([
    line([[79.530, 17.983], [79.531, 17.983]]),
    line([[79.531, 17.983], [79.532, 17.983]])
  ])]);
  assert.equal(components(g).length, 1);
  assert.equal(g.adj.size, 3);
});

test('disjoint ways stay separate components', () => {
  const g = buildGraph([fc([
    line([[79.530, 17.983], [79.531, 17.983]]),
    line([[79.540, 17.990], [79.541, 17.990]])
  ])]);
  assert.equal(components(g).length, 2);
});

test('an edge costs its own length', () => {
  const g = buildGraph([fc([line([[79.53, 17.983], [79.53, 17.984]])])]);
  const e = g.adj.get(key([79.53, 17.983])).get(key([79.53, 17.984]));
  assert.ok(Math.abs(e.metres - 111) < 2, `metres ${e.metres}`);
  assert.equal(e.cost, e.metres, 'a footway should cost its own length');
});

test('walking takes a shorter road over a longer footway', () => {
  const road = {
    type: 'Feature',
    geometry: { type: 'LineString', coordinates: [[79.530, 17.983], [79.530, 17.984]] },
    properties: { highway: 'unclassified' }
  };
  const foot = {
    type: 'Feature',
    geometry: { type: 'LineString', coordinates: [[79.530, 17.983], [79.5305, 17.983], [79.5305, 17.984], [79.530, 17.984]] },
    properties: { highway: 'footway' }
  };
  const g = buildGraph([fc([road, foot])], { profile: 'walk', hour: 12 });
  const r = findRoute(g, [79.530, 17.983], [79.530, 17.984]);
  assert.ok(r.coordinates.every(c => c[0] === 79.530), `walked round the footway: ${JSON.stringify(r.coordinates)}`);
});

test('restricted paths are excluded', () => {
  const g = buildGraph([fc([
    line([[79.530, 17.983], [79.531, 17.983]], { access: 'restricted' })
  ])]);
  assert.equal(g.adj.size, 0);
});

test('daytime paths are included by day and dropped at night', () => {
  const feature = fc([line([[79.530, 17.983], [79.531, 17.983]], { access: 'daytime' })]);
  assert.equal(buildGraph([feature], { hour: 14 }).adj.size, 2);
  assert.equal(buildGraph([feature], { hour: 2 }).adj.size, 0);
});

test('the real campus network is one connected component', () => {
  const roads = JSON.parse(readFileSync('data/raw/roads.json', 'utf8'));
  const g = buildGraph([roads], { hour: 12 });
  assert.equal(components(g).length, 1);
});

test('the drive profile keeps only roads', () => {
  const ways = fc([
    line([[79.530, 17.983], [79.531, 17.983]], { highway: 'footway' }),
    line([[79.531, 17.983], [79.532, 17.983]], { highway: 'residential' })
  ]);
  const drive = buildGraph([ways], { hour: 12, profile: 'drive' });
  const walk = buildGraph([ways], { hour: 12, profile: 'walk' });
  assert.equal(drive.adj.size, 2, 'drive should drop the footway');
  assert.equal(walk.adj.size, 3, 'walk should keep both');
});

test('the cycle profile drops steps but keeps footways', () => {
  const ways = fc([
    line([[79.530, 17.983], [79.531, 17.983]], { highway: 'steps' }),
    line([[79.531, 17.983], [79.532, 17.983]], { highway: 'footway', bicycle: 'yes' })
  ]);
  assert.equal(buildGraph([ways], { hour: 12, profile: 'cycle' }).adj.size, 2);
});

test('the real network stays connected for driving', () => {
  const roads = JSON.parse(readFileSync('data/raw/roads.json', 'utf8'));
  const g = buildGraph([roads], { hour: 12, profile: 'drive' });
  assert.ok(g.adj.size > 100, `drive graph too small: ${g.adj.size}`);
});

const road = coords => ({
  type: 'FeatureCollection',
  features: [{ type: 'Feature', properties: { highway: 'service' },
               geometry: { type: 'LineString', coordinates: coords } }]
});
const footpath = coords => ({
  type: 'FeatureCollection',
  features: [{ type: 'Feature', properties: { highway: 'footway', access: 'open' },
               geometry: { type: 'LineString', coordinates: coords } }]
});

test('an end that sits on a road but far from its nodes still connects', () => {
  const r = road([[79.53, 17.984], [79.53, 17.985]]);
  const p = footpath([[79.531, 17.9845], [79.530011, 17.9845]]);
  assert.equal(components(buildGraph([r, p], { profile: 'walk' })).length, 1);
});

test('an end nowhere near a road is left alone', () => {
  const r = road([[79.53, 17.984], [79.53, 17.985]]);
  const p = footpath([[79.532, 17.9845], [79.5306, 17.9845]]);
  assert.equal(components(buildGraph([r, p], { profile: 'walk' })).length, 2);
});

test('stitching splits the segment so both sides stay reachable', () => {
  const r = road([[79.53, 17.984], [79.53, 17.985]]);
  const p = footpath([[79.531, 17.9845], [79.530011, 17.9845]]);
  const g = buildGraph([r, p], { profile: 'walk' });
  const south = key([79.53, 17.984]);
  const north = key([79.53, 17.985]);
  assert.ok(g.adj.has(south) && g.adj.has(north), 'original road ends vanished');
  assert.equal(components(g).length, 1, 'splitting the segment broke the road');
});

test('stitching is off when the tolerance is zero', () => {
  const r = road([[79.53, 17.984], [79.53, 17.985]]);
  const p = footpath([[79.531, 17.9845], [79.530011, 17.9845]]);
  assert.equal(components(buildGraph([r, p], { profile: 'walk', stitch: 0 })).length, 2);
});

const tagged = (props, coords) => ({
  type: 'FeatureCollection',
  features: [{ type: 'Feature', properties: props, geometry: { type: 'LineString', coordinates: coords } }]
});
const twoPoints = [[79.53, 17.984], [79.53, 17.985]];

test('bicycle=no keeps a way out of the cycle graph', () => {
  const banned = tagged({ highway: 'footway', bicycle: 'no' }, twoPoints);
  assert.equal(buildGraph([banned], { profile: 'cycle' }).adj.size, 0);
  assert.ok(buildGraph([banned], { profile: 'walk' }).adj.size > 0, 'walking should still be allowed');
});

test('foot=no keeps a way out of the walking graph', () => {
  const banned = tagged({ highway: 'service', foot: 'no' }, twoPoints);
  assert.equal(buildGraph([banned], { profile: 'walk' }).adj.size, 0);
  assert.ok(buildGraph([banned], { profile: 'drive' }).adj.size > 0, 'driving should still be allowed');
});

test('motor_vehicle=no keeps a way out of the driving graph', () => {
  const banned = tagged({ highway: 'service', motor_vehicle: 'no' }, twoPoints);
  assert.equal(buildGraph([banned], { profile: 'drive' }).adj.size, 0);
  assert.ok(buildGraph([banned], { profile: 'cycle' }).adj.size > 0);
});

test('bicycle=dismount means walk it, so it is not a cycle edge', () => {
  const off = tagged({ highway: 'footway', bicycle: 'dismount' }, twoPoints);
  assert.equal(buildGraph([off], { profile: 'cycle' }).adj.size, 0);
});

test('steps stay out of cycling unless explicitly allowed', () => {
  assert.equal(buildGraph([tagged({ highway: 'steps' }, twoPoints)], { profile: 'cycle' }).adj.size, 0);
  assert.ok(buildGraph([tagged({ highway: 'steps', bicycle: 'yes' }, twoPoints)],
                       { profile: 'cycle' }).adj.size > 0);
});

test('pedestrian ways require explicit bicycle access', () => {
  for (const highway of ['footway', 'path', 'pedestrian', 'corridor']) {
    const way = tagged({ highway }, twoPoints);
    assert.equal(buildGraph([way], { profile: 'cycle' }).adj.size, 0, highway);
    const walkable = buildGraph([way], { profile: 'walk', shortcuts: highway === 'corridor' }).adj.size > 0;
    assert.ok(walkable, highway);
  }
});

test('a designated shared path remains available for cycling', () => {
  for (const bicycle of ['yes', 'designated', 'permissive']) {
    assert.ok(buildGraph([tagged({ highway: 'footway', bicycle }, twoPoints)], { profile: 'cycle' }).adj.size > 0);
  }
});

test('an indoor way is not implicitly a bicycle route', () => {
  assert.equal(buildGraph([tagged({ highway: 'service', indoor: 'yes' }, twoPoints)], { profile: 'cycle' }).adj.size, 0);
});

test('access hours use campus time independently of the viewer timezone', async () => {
  const { campusHour } = await import('../js/graph.js');
  assert.equal(campusHour(new Date('2026-09-08T00:30:00Z')), 6);
  assert.equal(campusHour(new Date('2026-09-08T15:30:00Z')), 21);
});

test('a two-way end meeting the tail of a one-way road is not a dead end', () => {
  // A one-way service road M -> N ends at N, a two-way road leaves N for A,
  // and an unrelated road runs past 8 m east of N with both its own ends far
  // from everything. N is a real junction, so it must not be spliced across.
  const M = [79.5300, 17.9830], N = [79.5310, 17.9830], A = [79.5310, 17.9850];
  const drive = fc([
    line([M, N], { highway: 'service', oneway: 'yes' }),
    line([N, A], { highway: 'service' }),
    line([[79.53108, 17.9810], [79.53108, 17.9870]], { highway: 'service' })
  ]);
  const g = buildGraph([drive], { profile: 'drive', hour: 12 });
  const neighbours = [...g.adj.get(key(N)).keys()];
  assert.deepEqual(neighbours, [key(A)], `N was stitched to ${neighbours.join(' ')}`);
});

test('components treats one-way edges as connections, not as a split network', () => {
  const g = buildGraph([fc([
    // oneway=-1 points every edge back at the first node the search visits
    line([[79.530, 17.983], [79.531, 17.983]], { highway: 'service', oneway: '-1' }),
    line([[79.531, 17.983], [79.532, 17.983]], { highway: 'service', oneway: '-1' })
  ])], { profile: 'drive', hour: 12 });
  assert.equal(components(g).length, 1);
});

test('walking keeps to outdoor paths unless shortcuts through buildings are on', () => {
  const A = [79.530, 17.983], B = [79.531, 17.983], C = [79.531, 17.9845], D = [79.530, 17.9845];
  const net = fc([
    line([A, B], { highway: 'corridor', indoor: 'yes' }),
    line([A, D], { highway: 'footway' }), line([D, C], { highway: 'footway' }), line([C, B], { highway: 'footway' })
  ]);
  const outdoor = buildGraph([net], { profile: 'walk', hour: 12 });
  assert.ok(!outdoor.adj.get(key(A))?.has(key(B)), 'the corridor is not used by default');
  const through = buildGraph([net], { profile: 'walk', hour: 12, shortcuts: true });
  assert.ok(through.adj.get(key(A))?.has(key(B)), 'the corridor is used when allowed');
});

test('a road that needs a permit is not routed for anyone', () => {
  const net = fc([line([[79.530, 17.983], [79.531, 17.983]], { highway: 'unclassified', access: 'permit' })]);
  for (const profile of ['walk', 'cycle', 'drive']) {
    assert.equal(buildGraph([net], { profile, hour: 12 }).adj.size, 0, profile);
  }
});

test('a tiny piece cut off from a large network cannot capture a route end', () => {
  const main = [];
  for (let i = 0; i < 60; i++) main.push([79.530 + i * 0.0001, 17.983]);
  const net = fc([
    line(main, { highway: 'service' }),
    line([[79.5330, 17.98335], [79.5331, 17.98345]], { highway: 'service' })
  ]);
  const g = buildGraph([net], { profile: 'drive', hour: 12 });
  assert.equal(components(g).length, 1, 'the orphaned stub is dropped');
  const r = findRoute(g, main[0], [79.5330, 17.98336], 'drive');
  assert.ok(r, 'a destination beside the stub still gets a route along the main road');
});

test('small test networks are left alone', () => {
  const g = buildGraph([fc([
    line([[79.530, 17.983], [79.531, 17.983]]),
    line([[79.540, 17.990], [79.541, 17.990]])
  ])]);
  assert.equal(components(g).length, 2);
});

test('informal paths are shortcuts too, used only when shortcuts are on', () => {
  const A = [79.530, 17.983], B = [79.531, 17.983];
  const net = fc([line([A, B], { highway: 'path', informal: 'yes' })]);
  assert.equal(buildGraph([net], { profile: 'walk', hour: 12 }).adj.size, 0);
  assert.ok(buildGraph([net], { profile: 'walk', hour: 12, shortcuts: true }).adj.size > 0);
});
