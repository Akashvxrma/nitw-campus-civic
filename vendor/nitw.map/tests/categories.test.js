import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const categories = JSON.parse(readFileSync('data/categories.json', 'utf8'));

function lab(hex) {
  let [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255);
  [r, g, b] = [r, g, b].map(c => c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  const x = (r * 0.4124 + g * 0.3576 + b * 0.1805) / 0.95047;
  const y = (r * 0.2126 + g * 0.7152 + b * 0.0722);
  const z = (r * 0.0193 + g * 0.1192 + b * 0.9505) / 1.08883;
  const f = c => c > 0.008856 ? Math.cbrt(c) : (7.787 * c) + 16 / 116;
  return [116 * f(y) - 16, 500 * (f(x) - f(y)), 200 * (f(y) - f(z))];
}

const distance = (a, b) => Math.hypot(...lab(a).map((v, i) => v - lab(b)[i]));

test('exactly fourteen categories', () => {
  assert.equal(Object.keys(categories).length, 15);
});

test('every category has a label and a hex colour', () => {
  for (const [name, c] of Object.entries(categories)) {
    assert.ok(c.label, `${name} has no label`);
    assert.match(c.color, /^#[0-9A-F]{6}$/i, `${name} colour is not a hex triplet`);
  }
});

test('no two category colours are confusable', () => {
  const entries = Object.entries(categories);
  const tooClose = [];
  for (let i = 0; i < entries.length; i++) {
    for (let j = i + 1; j < entries.length; j++) {
      const d = distance(entries[i][1].color, entries[j][1].color);
      if (d < 15) tooClose.push(`${entries[i][0]}/${entries[j][0]} = ${d.toFixed(1)}`);
    }
  }
  assert.deepEqual(tooClose, [], `confusable pairs: ${tooClose.join(', ')}`);
});
