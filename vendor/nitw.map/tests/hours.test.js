import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, parseHours, status } from '../js/hours.js';

// A moment in campus time, so the tests mean the same thing on any machine.
// 2026-09-06 is a Sunday.
const at = (day, hh, mm = 0) => new Date(
  `2026-09-${String(6 + day).padStart(2, '0')}T${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}:00+05:30`);
const MON = 1, SAT = 6, SUN = 0;

test('a plain daily range parses', () => {
  const rules = parseHours('Mo-Su 09:00-21:00');
  assert.equal(rules.length, 1);
  assert.equal(rules[0].days.size, 7);
});

test('open inside the window, closed outside', () => {
  const spec = 'Mo-Su 09:00-21:00';
  assert.equal(status(spec, at(MON, 12)).open, true);
  assert.equal(status(spec, at(MON, 8)).open, false);
  assert.equal(status(spec, at(MON, 22)).open, false);
});

test('it reports when it closes and when it next opens', () => {
  const spec = 'Mo-Su 09:00-21:00';
  assert.equal(status(spec, at(MON, 12)).until, '21:00');
  assert.equal(status(spec, at(MON, 7)).opens, '09:00');
});

test('a different Sunday rule is honoured', () => {
  const spec = 'Mo-Sa 12:00-14:00, Su 12:00-14:30';
  assert.equal(status(spec, at(SAT, 14, 15)).open, false);
  assert.equal(status(spec, at(SUN, 14, 15)).open, true);
});

test('the malformed entry in the real data still parses', () => {
  const spec = 'Mo-Sa 12:00 to 14:00, Su 12:00 - 14:30';
  assert.ok(parseHours(spec), 'lenient parse failed');
  assert.equal(status(spec, at(MON, 13)).open, true);
  assert.equal(status(spec, at(SUN, 14, 15)).open, true);
});

test('24/7 is always open and closed is never', () => {
  assert.equal(status('24/7', at(MON, 3)).open, true);
  assert.deepEqual(parseHours('closed'), []);
  assert.equal(status('closed', at(MON, 12)).open, false);
});

test('an unparseable spec returns null rather than guessing', () => {
  assert.equal(parseHours('by appointment'), null);
  assert.equal(status('by appointment'), null);
  assert.equal(describe('by appointment'), null);
  assert.equal(status(undefined), null);
});

test('a window crossing midnight stays open after midnight', () => {
  const spec = 'Mo-Su 20:00-02:00';
  assert.equal(status(spec, at(MON, 23)).open, true);
  assert.equal(status(spec, at(MON, 1)).open, true);
  assert.equal(status(spec, at(MON, 5)).open, false);
});

test('describe reads as a sentence', () => {
  assert.match(describe('Mo-Su 09:00-21:00', at(MON, 12)), /^Open · closes 21:00$/);
  assert.match(describe('Mo-Su 09:00-21:00', at(MON, 7)), /^Closed · opens 09:00$/);
});

test('every opening_hours value in the real data is understood', () => {
  const files = ['data/raw/buildings.json', 'data/raw/amenities.json'];
  const specs = files.flatMap(f =>
    JSON.parse(readFileSync(f, 'utf8')).features
      .map(x => x.properties.opening_hours).filter(Boolean));
  // Live data, so the count swings as people edit OSM. The fixture tests above
  // cover the parser's range; this one only checks it copes with what is
  // actually on the campus right now, so it just needs the list to be non-empty.
  assert.ok(specs.length >= 1, `no opening_hours in the real data at all`);
  const unparsed = specs.filter(s => parseHours(s) === null);
  assert.deepEqual(unparsed, [], `could not parse: ${unparsed.join(' | ')}`);
});

test('a late window belongs to the day it started on', () => {
  const FRI = 5;
  const spec = 'Fr 22:00-02:00';
  assert.equal(status(spec, at(SAT, 1)).open, true, 'Friday night is still open at 1am on Saturday');
  assert.equal(status(spec, at(FRI, 1)).open, false, '1am on Friday belongs to Thursday night, which has no hours');
  assert.equal(status(spec, at(SAT, 3)).open, false);
});

test('open or closed is decided in campus time, not the viewer time zone', async () => {
  const { execFileSync } = await import('node:child_process');
  const run = tz => execFileSync(process.execPath, ['--input-type=module', '-e',
    `import { describe } from ${JSON.stringify(new URL('../js/hours.js', import.meta.url).href)};
     console.log(describe('Mo-Fr 09:00-17:00', new Date('2026-09-11T10:00:00+05:30')))`],
    { env: { ...process.env, TZ: tz } }).toString().trim();
  assert.equal(run('America/New_York'), 'Open · closes 17:00');
  assert.equal(run('Asia/Kolkata'), 'Open · closes 17:00');
});

test('a place open all day does not claim to close at midnight', () => {
  assert.equal(describe('24/7', at(MON, 12)), 'Open 24 hours');
  assert.equal(describe('Mo-Su 00:00-24:00', at(MON, 23, 30)), 'Open 24 hours');
});
