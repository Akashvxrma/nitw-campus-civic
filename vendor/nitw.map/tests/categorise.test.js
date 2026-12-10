import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { deriveCategory } from '../js/categorise.js';

const categories = JSON.parse(readFileSync('data/categories.json', 'utf8'));

test('hostels come from building=dormitory', () => {
  assert.equal(deriveCategory({ building: 'dormitory' }), 'blocks');
});

test('the institutional food courts come out as mess, cafes as food', () => {
  assert.equal(deriveCategory({ amenity: 'food_court' }), 'mess');
  assert.equal(deriveCategory({ amenity: 'cafe' }), 'food');
});

test('a department tag makes a building academic even when building=yes', () => {
  assert.equal(deriveCategory({ building: 'yes', department: 'chemistry' }), 'academic');
});

test('amenity wins over the building tag', () => {
  assert.equal(deriveCategory({ building: 'university', amenity: 'library' }), 'library');
});

test('sports grounds come from leisure', () => {
  assert.equal(deriveCategory({ leisure: 'stadium' }), 'sports');
  assert.equal(deriveCategory({ leisure: 'pitch' }), 'sports');
});

test('utility yards come from man_made or power', () => {
  assert.equal(deriveCategory({ power: 'substation' }), 'utility');
  assert.equal(deriveCategory({ man_made: 'water_tower' }), 'utility');
});

test('a plain building=yes is left uncategorised rather than guessed', () => {
  assert.equal(deriveCategory({ building: 'yes' }), null);
  assert.equal(deriveCategory({}), null);
});

test('every derived value is a real category', () => {
  const samples = [
    { building: 'dormitory' }, { amenity: 'food_court' }, { amenity: 'cafe' },
    { department: 'x' }, { leisure: 'stadium' }, { power: 'substation' },
    { building: 'retail' }, { shop: 'bakery' }, { amenity: 'clinic' },
    { building: 'bungalow' }, { office: 'university' }, { amenity: 'parking' }
  ];
  for (const s of samples) {
    const c = deriveCategory(s);
    assert.ok(categories[c], `${JSON.stringify(s)} gave "${c}", not in categories.json`);
  }
});

test('it categorises a useful share of the real extract', () => {
  const buildings = JSON.parse(readFileSync('data/raw/buildings.json', 'utf8'));
  const withBuilding = buildings.features.filter(f => f.properties.building);
  const derived = withBuilding.filter(f => deriveCategory(f.properties));
  assert.ok(derived.length >= 45,
    `only ${derived.length} of ${withBuilding.length} buildings categorised`);
});
