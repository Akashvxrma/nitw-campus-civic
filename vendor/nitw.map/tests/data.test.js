import { test } from 'node:test';
import assert from 'node:assert/strict';
import { correct } from '../js/data.js';

const collection = (...features) => ({ type: 'FeatureCollection', features });
const feature = properties => ({ type: 'Feature', geometry: null, properties });

test('a feature with no override is passed through untouched', () => {
  const raw = collection(feature({ '@id': 'way/1', name: 'Fine' }));
  assert.equal(correct(raw, new Map()), raw);
});

test('a wrong name is replaced', () => {
  const raw = collection(feature({ '@id': 'way/1', name: 'Wrng Naam' }));
  const out = correct(raw, new Map([['way/1', { anchor: 'way/1', tags: { name: 'Right Name' } }]]));
  assert.equal(out.features[0].properties.name, 'Right Name');
});

test('null deletes a tag that should not be there', () => {
  const raw = collection(feature({ '@id': 'way/1', name: 'Hall', department: 'metallurgy' }));
  const out = correct(raw, new Map([['way/1', { tags: { department: null } }]]));
  assert.equal('department' in out.features[0].properties, false);
});

test('tags that are not listed are left alone', () => {
  const raw = collection(feature({ '@id': 'way/1', name: 'Hall', operator: 'NITW' }));
  const out = correct(raw, new Map([['way/1', { tags: { name: 'Other' } }]]));
  assert.equal(out.features[0].properties.operator, 'NITW');
});

test('the raw collection is never mutated', () => {
  const raw = collection(feature({ '@id': 'way/1', name: 'Wrng Naam' }));
  correct(raw, new Map([['way/1', { tags: { name: 'Right Name' } }]]));
  assert.equal(raw.features[0].properties.name, 'Wrng Naam');
});

test('several keys are corrected at once', () => {
  const raw = collection(feature({ '@id': 'way/1', name: 'A', 'building:levels': '2' }));
  const out = correct(raw, new Map([
    ['way/1', { tags: { name: 'B', 'building:levels': '5' } }]
  ]));
  assert.equal(out.features[0].properties.name, 'B');
  assert.equal(out.features[0].properties['building:levels'], '5');
});

test('an override for an id that is not here affects nothing', () => {
  const raw = collection(feature({ '@id': 'way/1', name: 'Fine' }));
  const out = correct(raw, new Map([['way/999', { tags: { name: 'Nope' } }]]));
  assert.equal(out.features[0].properties.name, 'Fine');
});
