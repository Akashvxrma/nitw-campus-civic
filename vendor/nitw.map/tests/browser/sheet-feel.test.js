import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import puppeteer from 'puppeteer-core';
import { openMap, PORT, SITE } from './open-map.js';

let server, browser;
const feed = () => {
  const now = Date.now();
  const at = h => new Date(now + h * 3600e3).toISOString();
  return [{ id: 'feel-1', title: 'Feel event', category: 'music', anchor: 'way/297170787', status: 'scheduled',
    startsAt: at(-1), endsAt: at(1), organizer: 'Test club' }];
};

async function open() {
  const context = await browser.createBrowserContext();
  const page = await context.newPage();
  page.errors = [];
  page.on('pageerror', e => page.errors.push(e.message));
  await page.evaluateOnNewDocument(() => { try { localStorage.setItem('nitw-map:tour', 'seen'); } catch {} });
  await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
  await page.setRequestInterception(true);
  page.on('request', request => {
    if (!request.url().startsWith('https://map-api.sdcnitw.in/files/events.json')) return request.continue();
    request.respond({ status: 200, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: JSON.stringify(feed()) });
  });
  await openMap(page, `${SITE}/index.html`);
  await page.waitForSelector('.event-marker');
  await new Promise(resolve => setTimeout(resolve, 1000));
  return page;
}
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
const swipe = async (page, x, from, to) => {
  await page.mouse.move(x, from);
  await page.mouse.down();
  const steps = 10;
  for (let i = 1; i <= steps; i++) { await page.mouse.move(x, from + (to - from) * i / steps); await wait(16); }
  await page.mouse.up();
  await wait(1000);
};
// A slow software renderer can drop a whole mouse drag, so a drag that changed nothing is tried once more.
const swipeUntil = async (page, from, to, settled) => {
  for (let tries = 0; tries < 2; tries++) {
    const grip = await page.$eval('#event-grip', e => { const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; });
    await swipe(page, grip[0], grip[1], grip[1] + to - from);
    if (await page.waitForFunction(settled, { timeout: 4000 }).then(() => true, () => false)) return true;
  }
  return false;
};
const showEvent = page => page.evaluate(() => window.ui.showEvent(window.eventLayer.panelEvents[0]));
const state = page => page.$eval('#event-sheet', e => ({ hidden: e.hidden, peek: e.classList.contains('peek'), h: e.offsetHeight }));

before(async () => {
  server = spawn('python3', ['-m', 'http.server', PORT], { stdio: 'ignore' });
  await wait(800);
  browser = await puppeteer.launch({
    executablePath: process.env.CHROMIUM_PATH ?? '/usr/bin/chromium-browser', headless: 'new',
    args: ['--no-sandbox', '--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader']
  });
});
after(async () => { await browser?.close(); server?.kill(); });

test('dragging the event page down folds it to half, up opens it, and a long pull closes it', async () => {
  const page = await open();
  await showEvent(page);
  await wait(900);
  assert.equal((await state(page)).peek, false);
  assert.ok(await swipeUntil(page, 0, 260, () => !document.getElementById('event-sheet').hidden && document.getElementById('event-sheet').classList.contains('peek')), 'folded to half');
  assert.ok(await swipeUntil(page, 0, -300, () => !document.getElementById('event-sheet').classList.contains('peek')), 'back to full');
  assert.ok(await swipeUntil(page, 0, 260, () => document.getElementById('event-sheet').classList.contains('peek')), 'folded again');
  assert.ok(await swipeUntil(page, 0, 400, () => document.getElementById('event-sheet').hidden), 'flicked away');
  assert.deepEqual(page.errors, []);
  await page.browserContext().close();
});

test('a half-way drag springs back and the panel stays', async () => {
  const page = await open();
  await showEvent(page);
  await wait(900);
  const grip = await page.$eval('#event-grip', e => { const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; });
  await swipe(page, grip[0], grip[1], grip[1] + 30);
  const s = await state(page);
  assert.equal(s.hidden, false);
  await page.waitForFunction(() => document.getElementById('event-sheet').style.transform === '', { timeout: 8000 });
  await page.browserContext().close();
});

test('a place panel follows the thumb and goes when dragged away', async () => {
  const page = await open();
  await page.evaluate(() => { window.ui.openSheet('cat-sheet'); });
  await wait(900);
  const head = await page.$eval('#cat-sheet .sheet-title', e => { const r = e.getBoundingClientRect(); return [r.left + 20, r.top + r.height / 2]; });
  await swipe(page, head[0], head[1], head[1] + 40);
  assert.equal(await page.$eval('#cat-sheet', e => e.hidden), false, 'a small pull springs back');
  await swipe(page, head[0], head[1], head[1] + 420);
  assert.equal(await page.$eval('#cat-sheet', e => e.hidden), true);
  assert.equal(await page.$eval('#dock', e => e.hidden), false);
  await page.browserContext().close();
});

test('the page itself never bounces or selects', async () => {
  const page = await open();
  const css = await page.evaluate(() => [getComputedStyle(document.body).overscrollBehaviorY,
    getComputedStyle(document.querySelector('#dock-search')).userSelect]);
  assert.deepEqual(css, ['none', 'none']);
  await page.browserContext().close();
});
