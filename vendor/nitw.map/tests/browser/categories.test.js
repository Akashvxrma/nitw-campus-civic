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
  await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: 'dark' }]);
  await page.setViewport({ width: 1200, height: 900 });
  await page.goto(`${SITE}/index.html`, { waitUntil: 'networkidle0' });
  await new Promise(r => setTimeout(r, 5000));
  await page.$eval('#dock-cats', b => b.click());
  await new Promise(r => setTimeout(r, 500));
});

after(async () => {
  await browser?.close();
  server?.kill();
});

const settle = (ms = 400) => new Promise(r => setTimeout(r, ms));
const fill = () => page.evaluate(() => JSON.stringify(map.getPaintProperty('buildings-fill', 'fill-color')));

test('one row per category, none selected by default', async () => {
  const rows = await page.$$eval('.cat', els =>
    els.map(e => ({ cat: e.dataset.category, on: e.getAttribute('aria-pressed') })));
  assert.equal(rows.length, 15);
  assert.ok(rows.every(r => r.on === 'false'), 'a category started selected');
});

test('each row shows how many buildings it covers', async () => {
  const counts = await page.$$eval('.cat-count', els => els.map(e => Number(e.textContent)));
  assert.equal(counts.length, 15);
  assert.ok(counts.some(n => n > 10), `no category has a real count: ${counts}`);
  assert.ok(counts.every(n => Number.isFinite(n)), 'a count is not a number');
});

test('categories derived from OSM tags are present without any curation', async () => {
  const derived = await page.evaluate(() =>
    map.querySourceFeatures('buildings').filter(f => f.properties.category).length);
  assert.ok(derived > 40, `only ${derived} buildings carry a category`);
});

test('buildings keep their base colour until something is selected', async () => {
  const paint = await fill();
  // read the palette rather than a literal, so retuning colours is not a test change
  const { PALETTES } = await import('../../js/theme.js');
  assert.ok(paint.includes(PALETTES.dark.building.slice(1)), paint);
  assert.ok(!paint.includes('literal'), 'a selection is active before any click');
});

test('selecting a category colours the block, in 2D and in 3D', async () => {
  await page.click('.cat[data-category="blocks"]');
  await settle();
  const flat = await fill();
  const raised = await page.evaluate(() =>
    JSON.stringify(map.getPaintProperty('buildings-3d', 'fill-extrusion-color')));
  assert.ok(flat.includes('blocks'), flat);
  assert.ok(raised.includes('blocks'), 'the extrusion was not recoloured');
  assert.ok(!flat.includes('9B7BD4'), 'raw category colour used without muting');
});

test('the header counts what is selected', async () => {
  assert.match(await page.$eval('#cat-count', e => e.textContent), /1 of 15/);
});

test('All selects everything and Clear returns the map to calm', async () => {
  await page.click('#cat-all');
  await settle();
  assert.match(await page.$eval('#cat-count', e => e.textContent), /15 of 15/);

  await page.click('#cat-clear');
  await settle();
  assert.match(await page.$eval('#cat-count', e => e.textContent), /0 of 15/);
  assert.ok(!(await fill()).includes('literal'), 'still filtered after Clear');
});

test('the sheet says how many buildings have no category', async () => {
  assert.match(await page.$eval('#cat-note', e => e.textContent), /\d+ buildings have no category/);
});

test('the dock steps aside while a sheet is open', async () => {
  assert.ok(await page.$eval('#dock', e => e.hidden), 'dock still sits under the sheet');
  await page.click('#cat-sheet [data-close]');
  await settle();
  assert.ok(!(await page.$eval('#dock', e => e.hidden)), 'dock did not come back');
});
