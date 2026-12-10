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

test('construction layers exist for buildings, ways and standalone sites', async () => {
  for (const id of ['construction-building', 'construction-way', 'construction-site']) {
    assert.ok(await page.evaluate(l => !!map.getLayer(l), id), `missing ${id}`);
  }
});

test('nothing is marked while construction.json is empty', async () => {
  const marked = await page.evaluate(() =>
    map.querySourceFeatures('buildings').filter(f => f.properties.construction).length);
  assert.equal(marked, 0);
});

test('the dash pattern is set so closures read as marked off, not as a category', async () => {
  const dash = await page.evaluate(() =>
    map.getPaintProperty('construction-building', 'line-dasharray'));
  assert.ok(Array.isArray(dash) && dash.length >= 2, `expected a dasharray, got ${dash}`);
});

test('construction re-setting the source does not wipe categories', async () => {
  const categorised = await page.evaluate(() =>
    map.querySourceFeatures('buildings').filter(f => f.properties.category).length);
  assert.ok(categorised > 40, `categories lost: only ${categorised} remain`);

  await page.$eval('#dock-cats', b => b.click());
  await new Promise(r => setTimeout(r, 500));
  await page.click('.cat[data-category="blocks"]');
  await new Promise(r => setTimeout(r, 400));
  const paint = await page.evaluate(() =>
    JSON.stringify(map.getPaintProperty('buildings-fill', 'fill-color')));
  assert.ok(paint.includes('blocks'), paint);
  await page.click('#cat-sheet [data-close]');
});
