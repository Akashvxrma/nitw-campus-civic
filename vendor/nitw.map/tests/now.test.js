import { test } from 'node:test';
import assert from 'node:assert/strict';
import { nowSummary } from '../js/now.js';

// 13:00 on a Monday in Warangal.
const AT = new Date('2026-11-09T07:30:00Z');
const hours = n => new Date(AT.getTime() + n * 3600e3).toISOString();
const event = (id, from, to) => ({ id, title: id, startsAt: hours(from), endsAt: hours(to) });
const MESS = { name: 'IFC A Mess', meals: {
  lunch: { from: '12:00', to: '14:00', days: { mon: ['Chapati', 'Dum aloo', 'Chole', 'Buttermilk', 'Fryums'] } },
  dinner: { from: '19:30', to: '21:30', days: { mon: ['Pulka'] } } } };

test('events on now and those starting within three hours are listed, earliest first', () => {
  const { on, soon } = nowSummary({ at: AT, events: [event('later', 5, 6), event('soon', 2, 3), event('on', -1, 1),
    event('over', -3, -1), event('next', 1, 2)] });
  assert.deepEqual(on.map(e => e.id), ['on']);
  assert.deepEqual(soon.map(e => e.id), ['next', 'soon']);
});

test('the meal being served is shown with today\'s dishes', () => {
  const [meal] = nowSummary({ at: AT, messes: [MESS] }).meals;
  assert.deepEqual([meal.name, meal.live, meal.tomorrow, meal.range], ['Lunch', true, false, '12 to 2 pm']);
  assert.deepEqual(meal.items, ['Chapati', 'Dum aloo', 'Chole', 'Buttermilk']);
});

test('between meals the next one is shown, and after the last one tomorrow\'s first', () => {
  const at4 = new Date(AT.getTime() + 3 * 3600e3);
  assert.deepEqual((({ name, live, tomorrow }) => [name, live, tomorrow])(nowSummary({ at: at4, messes: [MESS] }).meals[0]), ['Dinner', false, false]);
  const night = new Date(AT.getTime() + 10 * 3600e3);
  const late = nowSummary({ at: night, messes: [MESS] }).meals[0];
  assert.deepEqual([late.name, late.live, late.tomorrow, late.items], ['Lunch', false, true, []]);
});

test('a mess with no meals and an empty campus give empty lists', () => {
  assert.deepEqual(nowSummary({ at: AT, messes: [{ name: 'New', meals: {} }] }), { on: [], soon: [], meals: [] });
});
