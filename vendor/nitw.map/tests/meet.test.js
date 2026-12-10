import { test } from 'node:test';
import assert from 'node:assert/strict';
import { meetLink, parseMeet } from '../js/meet.js';

test('a meeting link carries the spot to six decimals', () => {
  assert.equal(meetLink('https://map.sdcnitw.in', [79.5340861234, 17.9859129]), 'https://map.sdcnitw.in/?meet=79.534086,17.985913');
});

test('a link reads back to the same spot', () => {
  assert.deepEqual(parseMeet('79.534086,17.985913'), [79.534086, 17.985913]);
});

test('spots off campus and junk are refused', () => {
  for (const value of ['78.48,17.38', '17.985913,79.534086', '79.53', 'a,b', '79.53,17.98,1', '', null, '<script>,1'])
    assert.equal(parseMeet(value), null, String(value));
});
