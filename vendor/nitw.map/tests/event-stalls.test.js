import test from 'node:test';
import assert from 'node:assert/strict';
import { eventPoint, eventVenue, onShownVenue } from '../js/events.js';

const square = (x, y, d = 0.0002) => ({ type: 'Polygon',
  coordinates: [[[x, y], [x + d, y], [x + d, y + d], [x, y + d], [x, y]]] });
const data = {
  buildings: { type: 'FeatureCollection', features: [
    { type: 'Feature', geometry: square(79.53, 17.98), properties: { '@id': 'way/1', name: 'ALC', building: 'yes' } }] },
  rooms: [{ anchor: 'way/1', room: '101', at: [79.5301, 17.9801], floor: 0 }],
  features: { type: 'FeatureCollection', features: [
    { type: 'Feature', geometry: square(79.531, 17.981), properties: {
      id: 'stall-1', amenity: 'stall', name: 'Stall 1', since: '2026-10-25', until: '2026-10-26' } },
    { type: 'Feature', geometry: square(79.532, 17.982), properties: {
      id: 'stall-2', amenity: 'stall', name: 'Old stall', since: '2026-10-01', until: '2026-10-02' } }] }
};
const at = new Date('2026-10-25T12:00:00+05:30');
const event = anchor => ({ id: anchor, title: 'Robo race', category: 'talk', anchor, status: 'live',
  startsAt: '2026-10-25T10:00:00+05:30', endsAt: '2026-10-25T18:00:00+05:30' });

test('an event at a visible stall stands on the stall', () => {
  const [x, y] = eventPoint(event('stall-1'), data, at);
  assert.ok(Math.abs(x - 79.5311) < 1e-4 && Math.abs(y - 17.9811) < 1e-4);
  assert.equal(eventVenue(event('stall-1'), data, at).feature.properties.name, 'Stall 1');
  assert.equal(eventVenue(event('stall-1'), data, at).stall, true);
});

test('an event at a stall outside its dates has nowhere to stand', () => {
  assert.equal(eventPoint(event('stall-2'), data, at), null);
  assert.equal(onShownVenue(event('stall-2'), data, at), false);
  assert.equal(onShownVenue(event('stall-1'), data, at), true);
  assert.equal(onShownVenue(event('stall-1'), data, new Date('2026-10-27T00:00:00+05:30')), false);
});

test('other events keep standing in their room or building', () => {
  assert.deepEqual(eventPoint({ ...event('way/1'), room: '101' }, data, at), [79.5301, 17.9801]);
  const middle = eventPoint(event('way/1'), data, at);
  assert.ok(Math.abs(middle[0] - 79.53008) < 1e-4 && Math.abs(middle[1] - 17.98008) < 1e-4);
  assert.equal(eventVenue(event('way/1'), data, at).stall, false);
  assert.equal(eventPoint(event('way/404'), data, at), null);
  assert.equal(onShownVenue(event('way/404'), data, at), true);
});
