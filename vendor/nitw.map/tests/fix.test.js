import { test } from 'node:test';
import assert from 'node:assert/strict';
import { blend, circle } from '../js/fix.js';
import { metres } from '../js/geo.js';

const HERE = [79.5310, 17.9840];
const off = (m, bearing) => [HERE[0] + m * Math.sin(bearing) / 105700, HERE[1] + m * Math.cos(bearing) / 111000];
const fix = (coord, acc, t) => ({ coord, acc, t });

test('standing still, noisy fixes settle close to where you are', () => {
  let est = null, t = 0;
  for (let i = 0; i < 12; i++) est = blend(est, fix(off(25, i * 2.1), 30, (t += 1000)));
  assert.ok(metres(est.coord, HERE) < 12, `drifted ${Math.round(metres(est.coord, HERE))} m`);
  assert.ok(est.acc < 30, 'confidence should improve over repeated fixes');
});

test('one sharp fix outweighs a vague one', () => {
  const est = blend(fix(off(40, 0), 60, 0), fix(HERE, 5, 1000));
  assert.ok(metres(est.coord, HERE) < 4);
});

test('walking away is followed, not held back by the old estimate', () => {
  let est = fix(HERE, 8, 0);
  for (let s = 1; s <= 20; s++) est = blend(est, fix(off(1.4 * s, 0), 8, s * 1000));
  assert.ok(metres(est.coord, off(28, 0)) < 8, `lagging ${Math.round(metres(est.coord, off(28, 0)))} m behind`);
});

test('a jump far outside the uncertainty is taken as the new position', () => {
  const est = blend(fix(HERE, 5, 0), fix(off(300, 1), 10, 1000));
  assert.ok(metres(est.coord, off(300, 1)) < 1);
});

test('the accuracy circle has the right radius', () => {
  const ring = circle(HERE, 30);
  for (const p of ring) assert.ok(Math.abs(metres(p, HERE) - 30) < 1);
  assert.deepEqual(ring[0], ring.at(-1));
});
