import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildGraph } from '../js/graph.js';
import { planJourney } from '../js/park.js';

test('chooses the reachable entrance with the shorter route, not the nearer gate', () => {
  const from = [79.530,17.983], near = [79.5305,17.9832], far = [79.531,17.983];
  const roads = {type:'FeatureCollection',features:[
    {type:'Feature',properties:{highway:'footway'},geometry:{type:'LineString',coordinates:[from,[79.530,17.986],[79.5305,17.986],near]}},
    {type:'Feature',properties:{highway:'footway'},geometry:{type:'LineString',coordinates:[from,far]}}
  ]};
  const graph = buildGraph([roads],{stitch:0});
  const trip = planJourney({profile:'walk', vehicle:graph, walk:graph,
    from:{coord:from},to:{coord:near,gates:[near,far]}});
  assert.deepEqual(trip.to, far);
  assert.ok(trip.distance < 120);
});

test('batch transfer trees retain one-way travel in both traversal directions', async () => {
  const { routesTo, findRoute } = await import('../js/route.js');
  const a = [79.530,17.983], b = [79.532,17.983], middle = [79.531,17.983];
  const graph = buildGraph([{type:'FeatureCollection',features:[
    {type:'Feature',properties:{highway:'service',oneway:'yes'},geometry:{type:'LineString',coordinates:[a,b]}}
  ]}],{profile:'drive',stitch:0});
  const forward = routesTo(graph, a, [middle,b], 'drive');
  const reverse = routesTo(graph, b, [a,middle], 'drive', true);
  assert.ok(Math.abs(forward[1].distance - findRoute(graph,a,b,'drive').distance) < 0.01);
  assert.deepEqual(reverse[0].coordinates[0], a);
  assert.deepEqual(reverse[0].coordinates.at(-1), b);
  assert.equal(routesTo(graph,b,[a],'drive')[0], null);
  assert.equal(routesTo(graph,a,[b],'drive',true)[0], null);
  assert.equal(graph.coords.size, 2, 'queries must not mutate cached graphs');
});
