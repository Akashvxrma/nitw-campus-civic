import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gatesOf } from '../js/data.js';

const building = (id, ring) => ({
  type: 'Feature', properties: { '@id': id },
  geometry: { type: 'Polygon', coordinates: [ring] }
});
const node = (id, coord, entrance) => ({
  type: 'Feature', properties: { '@id': id, entrance },
  geometry: { type: 'Point', coordinates: coord }
});
const ring = [[79.53, 17.984], [79.531, 17.984], [79.531, 17.985], [79.53, 17.985], [79.53, 17.984]];
const buildings = { type: 'FeatureCollection', features: [building('way/1', ring)] };
const fc = (...f) => ({ type: 'FeatureCollection', features: f });

test('an entrance node on the outline is attached to that building', () => {
  const gates = gatesOf(buildings, fc(node('node/9', [79.531, 17.984], 'main')), new Map());
  assert.deepEqual(gates.get('way/1'), [[79.531, 17.984]]);
});

test('an entrance node that is not on any outline is ignored', () => {
  const gates = gatesOf(buildings, fc(node('node/9', [79.6, 17.9], 'main')), new Map());
  assert.equal(gates.size, 0);
});

test('exits and emergency doors are not routing targets', () => {
  const gates = gatesOf(buildings, fc(
    node('node/9', [79.531, 17.984], 'exit'),
    node('node/10', [79.53, 17.985], 'emergency')), new Map());
  assert.equal(gates.size, 0);
});

test('curated gates still work where OSM has none', () => {
  const places = new Map([['way/1', { anchor: 'way/1', entrances: [[79.5305, 17.9841]] }]]);
  const gates = gatesOf(buildings, fc(), places);
  assert.deepEqual(gates.get('way/1'), [[79.5305, 17.9841]]);
});

test('a single curated coordinate is accepted as well as a list', () => {
  const places = new Map([['way/1', { anchor: 'way/1', entrance: [79.5305, 17.9841] }]]);
  assert.deepEqual(gatesOf(buildings, fc(), places).get('way/1'), [[79.5305, 17.9841]]);
});

test('osm and curated gates are both offered to the router', () => {
  const places = new Map([['way/1', { anchor: 'way/1', entrances: [[79.5305, 17.9841]] }]]);
  const gates = gatesOf(buildings, fc(node('node/9', [79.531, 17.984], 'main')), places);
  assert.equal(gates.get('way/1').length, 2);
});

test('a multipolygon building claims entrances on any of its rings', () => {
  const multi = { type: 'FeatureCollection', features: [{
    type: 'Feature', properties: { '@id': 'relation/5' },
    geometry: { type: 'MultiPolygon', coordinates: [[ring]] } }] };
  const gates = gatesOf(multi, fc(node('node/9', [79.531, 17.985], 'yes')), new Map());
  assert.deepEqual(gates.get('relation/5'), [[79.531, 17.985]]);
});

test('a secondary door is a door', () => {
  const gates = gatesOf(buildings, fc(node('node/9', [79.531, 17.984], 'secondary')), new Map());
  assert.deepEqual(gates.get('way/1'), [[79.531, 17.984]]);
});

test('entrance=no is not an entrance', () => {
  assert.equal(gatesOf(buildings, fc(node('node/9', [79.531, 17.984], 'no')), new Map()).size, 0);
});

const dept = (props) => ({ type: 'FeatureCollection', features: [{
  type: 'Feature', properties: { '@id': 'way/1', ...props }, geometry: { type: 'Polygon', coordinates: [ring] } }] });

test('a department is reached only by its main entrance when it has one', () => {
  const gates = gatesOf(dept({ building: 'university', department: 'mechanical' }), fc(
    node('node/9', [79.531, 17.984], 'main'),
    node('node/10', [79.53, 17.985], 'secondary'),
    node('node/11', [79.531, 17.985], 'yes')), new Map());
  assert.deepEqual(gates.get('way/1'), [[79.531, 17.984]]);
});

test('a department with no main entrance tagged keeps the doors it has', () => {
  const gates = gatesOf(dept({ building: 'university', department: 'management' }), fc(
    node('node/10', [79.53, 17.985], 'secondary')), new Map());
  assert.deepEqual(gates.get('way/1'), [[79.53, 17.985]]);
});

test('other buildings still use any of their doors', () => {
  const gates = gatesOf(dept({ building: 'dormitory' }), fc(
    node('node/9', [79.531, 17.984], 'main'),
    node('node/10', [79.53, 17.985], 'secondary')), new Map());
  assert.equal(gates.get('way/1').length, 2);
});
