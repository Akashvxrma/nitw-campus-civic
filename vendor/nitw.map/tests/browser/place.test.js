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

const settle = (ms = 700) => new Promise(r => setTimeout(r, ms));

async function tapBuilding() {
  const point = await page.evaluate(() => {
    const chrome = ['#dock', '.maplibregl-ctrl-top-right'].map(s => document.querySelector(s))
      .filter(Boolean).map(e => e.getBoundingClientRect());
    const clear = p => chrome.every(r =>
      p.x < r.left - 20 || p.x > r.right + 20 || p.y < r.top - 20 || p.y > r.bottom + 20);

    for (let x = 80; x < innerWidth - 80; x += 12) {
      for (let y = 80; y < innerHeight - 80; y += 12) {
        const p = { x, y };
        if (!clear(p)) continue;
        const hit = map.queryRenderedFeatures([x, y], { layers: ['buildings-fill'] })
          .find(f => f.properties.building && f.properties.name);
        if (hit) return { x, y, name: hit.properties.name };
      }
    }
    return null;
  });
  assert.ok(point, 'found no clickable building anywhere on screen');
  await page.mouse.click(point.x, point.y);
  await settle();
  return point;
}

test('tapping a building opens a small popup naming it', async () => {
  const picked = await tapBuilding();
  assert.equal((await page.$$('.popup')).length, 1, 'no popup appeared');
  assert.equal(await page.$eval('.popup-name', e => e.textContent), picked.name);
  assert.ok((await page.$eval('.popup-cat', e => e.textContent)).length, 'no category line');
});

test('the popup stays small enough not to cover the map', async () => {
  const box = await page.$eval('.popup', el => {
    const b = el.getBoundingClientRect();
    return { w: Math.round(b.width), h: Math.round(b.height) };
  });
  assert.ok(box.w <= 340, `popup is ${box.w}px wide`);
  assert.ok(box.h <= 140, `popup is ${box.h}px tall`);
});

test('Details opens the panel for that building', async () => {
  const name = await page.$eval('.popup-name', e => e.textContent);
  await page.$eval('.popup-more', el => el.click());
  await settle();
  assert.ok(!(await page.$eval('#detail', e => e.hidden)), 'detail panel stayed closed');
  assert.equal(await page.$eval('#detail-name', e => e.textContent), name);
  assert.equal((await page.$$('.popup')).length, 0, 'popup should close behind the panel');
});

test('with nothing surveyed the panel says so rather than showing blanks', async () => {
  const body = await page.$eval('#detail-body', e => e.textContent);
  assert.match(body, /Rooms not mapped yet/);
  assert.equal((await page.$$('#detail-body .room')).length, 0);
});

test('a building with no photo gets a plain header, not an empty image box', async () => {
  const hero = await page.$eval('#detail-hero', e => e.classList.contains('has-photo'));
  assert.equal(hero, false, 'hero claimed a photo that does not exist');
  const shown = await page.$eval('#detail-photo', e => getComputedStyle(e).display);
  assert.equal(shown, 'none', 'the photo element should not take up space');
});

test('the panel links back to the feature on openstreetmap', async () => {
  const href = await page.$eval('#detail-src a', e => e.getAttribute('href'));
  assert.match(href, /^https:\/\/www\.openstreetmap\.org\/(way|node|relation)\/\d+$/);
});

test('the panel only prints facts that exist', async () => {
  const labels = await page.$$eval('#detail-body .facts dt', els => els.map(e => e.textContent));
  const values = await page.$$eval('#detail-body .facts dd', els => els.map(e => e.textContent.trim()));
  assert.equal(labels.length, values.length);
  assert.ok(values.every(v => v.length > 0), 'a fact row rendered with an empty value');
});

test('Route here sends the building to the route panel', async () => {
  const name = await page.$eval('#detail-name', e => e.textContent);
  await page.click('#detail-route');
  await settle();
  assert.ok(!(await page.$eval('#route-sheet', e => e.hidden)), 'route sheet did not open');
  assert.equal(await page.$eval('#route-to', e => e.value), name);
  assert.ok((await page.$$eval('.pin', els => els.map(e => e.className)))
    .some(c => c.includes('pin-to')), 'no destination pin placed');
});

test('Escape closes whatever is open', async () => {
  await page.keyboard.press('Escape');
  await settle(400);
  assert.ok(await page.$eval('#route-sheet', e => e.hidden));
  assert.ok(await page.$eval('#detail', e => e.hidden));
  assert.ok(!(await page.$eval('#dock', e => e.hidden)));
});
