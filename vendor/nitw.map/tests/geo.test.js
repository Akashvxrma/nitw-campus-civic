import { test } from 'node:test';
import assert from 'node:assert/strict';
import { centroid, distanceToPath, metres, routingPoint, validEntrances } from '../js/geo.js';

const square = {
  type: 'Polygon',
  coordinates: [[[79.530, 17.983], [79.531, 17.983], [79.531, 17.984], [79.530, 17.984], [79.530, 17.983]]]
};

test('centroid of a square is its middle', () => {
  const [x, y] = centroid(square);
  assert.ok(Math.abs(x - 79.5305) < 1e-4);
  assert.ok(Math.abs(y - 17.9835) < 1e-4);
});

test('routingPoint falls back to the centroid when no entrance is given', () => {
  assert.deepEqual(routingPoint(square, undefined), centroid(square));
  assert.deepEqual(routingPoint(square, null), centroid(square));
});

test('routingPoint uses a nearby entrance', () => {
  const entrance = [79.5308, 17.9832];
  assert.deepEqual(routingPoint(square, entrance), entrance);
});

test('routingPoint rejects an entrance beyond the drift limit', () => {
  assert.deepEqual(routingPoint(square, [79.60, 18.05]), centroid(square));
});

test('routingPoint ignores a malformed entrance', () => {
  assert.deepEqual(routingPoint(square, [79.53]), centroid(square));
  assert.deepEqual(routingPoint(square, 'somewhere'), centroid(square));
});

test('distanceToPath is zero on the line and grows off it', () => {
  const path = [[79.530, 17.983], [79.532, 17.983]];
  assert.ok(distanceToPath([79.531, 17.983], path) < 1);
  const off = distanceToPath([79.531, 17.9835], path);
  assert.ok(Math.abs(off - 55) < 10, `${off}`);
});

test('distanceToPath measures to the nearest end when past the segment', () => {
  const path = [[79.530, 17.983], [79.531, 17.983]];
  const beyond = distanceToPath([79.533, 17.983], path);
  assert.ok(Math.abs(beyond - metres([79.533, 17.983], [79.531, 17.983])) < 1);
});

test('a single entrance still works', () => {
  const entrance = [79.5308, 17.9832];
  assert.deepEqual(routingPoint(square, entrance), entrance);
});

test('with several gates it picks the one nearest the approach', () => {
  const west = [79.5299, 17.9835];
  const east = [79.5311, 17.9835];
  assert.deepEqual(routingPoint(square, [west, east], [79.5280, 17.9835]), west);
  assert.deepEqual(routingPoint(square, [west, east], [79.5330, 17.9835]), east);
});

test('with no approach given it uses the first valid gate', () => {
  const west = [79.5299, 17.9835];
  const east = [79.5311, 17.9835];
  assert.deepEqual(routingPoint(square, [west, east]), west);
});

test('gates beyond the drift limit are dropped, not chosen', () => {
  const good = [79.5308, 17.9832];
  const bogus = [79.60, 18.05];
  assert.deepEqual(routingPoint(square, [bogus, good], [79.60, 18.05]), good);
  assert.deepEqual(routingPoint(square, [bogus]), centroid(square));
});

test('validEntrances reports what survived', () => {
  assert.equal(validEntrances(square, [[79.5308, 17.9832], [79.60, 18.05]]).length, 1);
  assert.deepEqual(validEntrances(square, undefined), []);
});
