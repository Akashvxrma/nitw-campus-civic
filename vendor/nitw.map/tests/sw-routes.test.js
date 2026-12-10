import { test } from 'node:test';
import assert from 'node:assert/strict';
import '../js/sw-routes.js';

const O = 'https://map.sdcnitw.in';
const how = (path, method = 'GET') => globalThis.strategyFor(method, path.startsWith('http') ? path : O + path, O);

test('the map and its data are fetched fresh, with the saved copy as a fallback', () => {
  for (const path of ['/', '/?to=Library', '/index.html', '/js/main.js', '/data/raw/buildings.json', '/style.json'])
    assert.equal(how(path), 'fresh', path);
});

test('files that never change are served from the saved copy', () => {
  assert.equal(how('/vendor/maplibre/maplibre-gl.js'), 'fixed');
  assert.equal(how('/font/Barlow.woff2'), 'fixed');
});

test('forms, share pages, the api and other sites are left alone', () => {
  for (const path of ['/survey/', '/events/new/', '/event/k7m2q', '/api/v1/events', '/admin/', '/sw.js',
    'https://map-api.sdcnitw.in/files/events.json', 'https://accounts.google.com/gsi/client'])
    assert.equal(how(path), 'skip', path);
});

test('nothing but GET is answered', () => {
  assert.equal(how('/data/mess.json', 'POST'), 'skip');
});
