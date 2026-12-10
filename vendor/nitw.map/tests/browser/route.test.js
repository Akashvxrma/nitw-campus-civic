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

const routeFeatures = () => page.evaluate(() => map.querySourceFeatures('route').length);

test('route layer exists and starts empty', async () => {
  assert.ok(await page.evaluate(() => !!map.getLayer('route')));
  assert.equal(await routeFeatures(), 0);
});

test('the route colour is not the reserved live-data blue', async () => {
  const colour = await page.evaluate(() => map.getPaintProperty('route', 'line-color'));
  assert.notEqual(String(colour).toUpperCase(), '#5BC8FF');
});

test('the route layer draws above the buildings', async () => {
  const order = await page.evaluate(() => map.getStyle().layers.map(l => l.id));
  assert.ok(order.indexOf('route') > order.indexOf('buildings-fill'),
    'route is painted under the buildings');
});
