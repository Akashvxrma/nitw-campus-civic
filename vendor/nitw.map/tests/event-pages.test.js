import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = path => readFileSync(path, 'utf8');
// Each theme block's tokens, in order: dark, light, light before the theme script runs.
const tokens = css => [...css.matchAll(/:root(?:\[data-theme="light"\]|:not\(\[data-theme="dark"\]\))?\s*\{([^}]*)\}/g)]
  .map(m => Object.fromEntries([...m[1].matchAll(/--([\w-]+)\s*:\s*([^;]+);/g)].map(t => [t[1], t[2].trim()])))
  .filter(block => 'ink' in block);

test("the form pages wear the map's colours in both themes", () => {
  const map = tokens(read('index.html')), form = tokens(read('events/form.css'));
  assert.equal(map.length, 3);
  assert.deepEqual(form, map);
});

test('the form pages load nothing but their own files', () => {
  for (const page of ['events/new/index.html', 'events/edit/index.html']) {
    const html = read(page);
    const urls = [...html.matchAll(/(?:src|href)="([^"]+)"/g)].map(m => m[1]);
    assert.ok(urls.every(u => !/^(https?:)?\/\//.test(u)), page);
    assert.doesNotMatch(html, /<script(?![^>]*type="module" src=)/, page);
  }
});
