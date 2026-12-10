import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildGraph } from '../js/graph.js';
import { findRoute, nearestNode } from '../js/route.js';

const line = coords => ({
  type: 'Feature',
  geometry: { type: 'LineString', coordinates: coords },
  properties: { highway: 'footway' }
});
const fc = features => ({ type: 'FeatureCollection', features });

const grid = fc([
  line([[79.530, 17.983], [79.531, 17.983]]),
  line([[79.531, 17.983], [79.532, 17.983]]),
  line([[79.530, 17.983], [79.530, 17.985], [79.532, 17.985], [79.532, 17.983]])
]);

test('nearestNode snaps to the closest vertex', () => {
  const g = buildGraph([grid], { hour: 12 });
  assert.equal(nearestNode(g, [79.53002, 17.98301]), '79.5300000,17.9830000');
});

test('route between adjacent nodes is the direct edge', () => {
  const g = buildGraph([grid], { hour: 12 });
  const r = findRoute(g, [79.530, 17.983], [79.531, 17.983]);
  assert.equal(r.coordinates.length, 2);
  assert.ok(Math.abs(r.distance - 106) < 5, `${r.distance}`);
});

test('A* picks the short way, not the long way', () => {
  const g = buildGraph([grid], { hour: 12 });
  const r = findRoute(g, [79.530, 17.983], [79.532, 17.983]);
  assert.equal(r.coordinates.length, 3);
  assert.ok(r.distance < 250, `took the long way: ${r.distance}`);
});

test('walking time is reported in minutes', () => {
  const g = buildGraph([grid], { hour: 12 });
  const r = findRoute(g, [79.530, 17.983], [79.532, 17.983]);
  assert.ok(r.minutes >= 1 && r.minutes < 10, `${r.minutes}`);
});

test('unreachable destination returns null', () => {
  const split = fc([
    line([[79.530, 17.983], [79.531, 17.983]]),
    line([[79.540, 17.990], [79.541, 17.990]])
  ]);
  const g = buildGraph([split], { hour: 12 });
  assert.equal(findRoute(g, [79.530, 17.983], [79.541, 17.990]), null);
});

test('routes across the real campus network', () => {
  const roads = JSON.parse(readFileSync('data/raw/roads.json', 'utf8'));
  const g = buildGraph([roads], { hour: 12 });
  const nodes = [...g.coords.values()];
  const r = findRoute(g, nodes[0], nodes[nodes.length - 1]);
  assert.ok(r, 'no route found on a fully connected network');
  assert.ok(r.distance > 0);
});

test('two endpoints on the same long segment use only the intervening distance', () => {
  const graph = buildGraph([fc([line([[79.530, 17.983], [79.532, 17.983]])])], { stitch: 0 });
  const before = JSON.stringify([...graph.adj].map(([k, edges]) => [k, [...edges]]));
  const route = findRoute(graph, [79.5305, 17.983], [79.5315, 17.983]);
  assert.deepEqual(route.coordinates, [[79.5305, 17.983], [79.5315, 17.983]]);
  assert.ok(route.distance > 100 && route.distance < 110);
  assert.equal(JSON.stringify([...graph.adj].map(([k, edges]) => [k, [...edges]])), before);
});

test('one-way driving supports forward partial routes and refuses reverse routes', () => {
  const feature = line([[79.530, 17.983], [79.532, 17.983]]);
  feature.properties = { highway: 'service', oneway: 'yes' };
  const graph = buildGraph([fc([feature])], { profile: 'drive', stitch: 0 });
  assert.ok(findRoute(graph, [79.5305, 17.983], [79.5315, 17.983], 'drive'));
  assert.equal(findRoute(graph, [79.5315, 17.983], [79.5305, 17.983], 'drive'), null);
  const walk = buildGraph([fc([feature])], { profile: 'walk', stitch: 0 });
  assert.ok(findRoute(walk, [79.5315, 17.983], [79.5305, 17.983]));
});

test('reverse one-way and bicycle exceptions are respected', () => {
  const feature = line([[79.530, 17.983], [79.532, 17.983]]);
  feature.properties = { highway: 'service', oneway: '-1', 'oneway:bicycle': 'no' };
  const drive = buildGraph([fc([feature])], { profile: 'drive', stitch: 0 });
  assert.equal(findRoute(drive, [79.530, 17.983], [79.532, 17.983]), null);
  assert.ok(findRoute(drive, [79.532, 17.983], [79.530, 17.983]));
  const cycle = buildGraph([fc([feature])], { profile: 'cycle', stitch: 0 });
  assert.ok(findRoute(cycle, [79.530, 17.983], [79.532, 17.983]));
});
