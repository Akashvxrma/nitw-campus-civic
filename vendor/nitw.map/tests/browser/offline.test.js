import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import puppeteer from 'puppeteer-core';
import { PORT, SITE, openMap } from './open-map.js';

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
});

after(async () => {
  await browser?.close();
  server?.kill();
});

test('after one visit the map opens with no network', async () => {
  const url = `${SITE}/index.html?sw`;
  await openMap(page, url);
  await page.evaluate(() => navigator.serviceWorker.ready);
  // The first load ran before the worker took over; this one passes through it and is kept.
  await openMap(page, url);
  assert.ok(await page.evaluate(() => Boolean(navigator.serviceWorker.controller)));
  await page.setOfflineMode(true);
  await openMap(page, url);
  assert.equal(await page.$eval('#startup', e => e.hidden), true);
  assert.ok(await page.evaluate(() => window.ui && document.querySelector('.maplibregl-canvas') !== null));
  await page.setOfflineMode(false);
});
