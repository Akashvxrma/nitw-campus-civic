import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import puppeteer from 'puppeteer-core';
import { PORT, SITE } from './open-map.js';

let server, browser, page;

before(async () => {
  server = spawn('python3', ['-m', 'http.server', PORT], { stdio: 'ignore' });
  await new Promise(r => setTimeout(r, 800));
  browser = await puppeteer.launch({
    executablePath: process.env.CHROMIUM_PATH ?? '/usr/bin/chromium-browser',
    headless: 'new',
    args: ['--no-sandbox', '--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader']
  });
  page = await browser.newPage();
  await page.evaluateOnNewDocument(() => { try { localStorage.setItem('nitw-map:tour', 'seen'); } catch {} });
  await page.setViewport({ width: 1200, height: 900 });
  await page.goto(`${SITE}/index.html`, { waitUntil: 'networkidle0' });
  await new Promise(r => setTimeout(r, 5000));
});

after(async () => {
  await browser?.close();
  server?.kill();
});

// Raw label counts fall as you zoom in, because the viewport covers less ground.
// What thinning actually means is the share of the named buildings you can see
// that get a label, so that is what gets measured.
const coverageAt = async zoom => {
  // Wait for the map to finish, not for a fixed time: on a busy machine label
  // placement can outlast any sleep, and then every zoom reads the same.
  await page.evaluate(z => new Promise(resolve => {
    map.once('idle', resolve);
    map.setZoom(z);
    map.triggerRepaint();
  }), zoom);
  await new Promise(r => setTimeout(r, 300));
  return page.evaluate(() => {
    const named = map.queryRenderedFeatures({ layers: ['buildings-fill'] })
      .filter(f => f.properties.name);
    const ids = new Set(named.map(f => f.properties['@id']));
    const labelled = new Set(map.queryRenderedFeatures({ layers: ['building-labels'] })
      .map(f => f.properties['@id']));
    if (!ids.size) return null;
    return [...ids].filter(id => labelled.has(id)).length / ids.size;
  });
};

test('every building carries a computed footprint area', async () => {
  const missing = await page.evaluate(() =>
    map.querySourceFeatures('buildings').filter(f => typeof f.properties.area !== 'number').length);
  assert.equal(missing, 0);
});

test('zooming out thins the labels instead of showing all of them', async () => {
  const far = await coverageAt(14);
  const mid = await coverageAt(15.5);
  const near = await coverageAt(17.5);
  const pct = v => v === null ? 'n/a' : `${Math.round(v * 100)}%`;

  assert.ok(far !== null && mid !== null && near !== null, 'no named buildings in view');
  assert.ok(far < mid, `z14 labelled ${pct(far)}, z15.5 ${pct(mid)} — not thinning`);
  assert.ok(mid < near, `z15.5 labelled ${pct(mid)}, z17.5 ${pct(near)} — not thinning`);
  assert.ok(far <= 0.5, `z14 labels ${pct(far)} of visible names, too dense`);
  // not 100%: MapLibre drops labels that would collide, which is what we want
  assert.ok(near > 0.7, `z17.5 only labels ${pct(near)}, should be most of them`);
});
