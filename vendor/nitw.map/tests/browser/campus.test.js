import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import puppeteer from 'puppeteer-core';
import { openMap, PORT, SITE } from './open-map.js';

let server, browser;
const feed = () => {
  const now = Date.now();
  const at = h => new Date(now + h * 3600e3).toISOString();
  return [{ id: 'campus-1', title: 'Campus event', category: 'music', anchor: 'way/297170787', status: 'scheduled',
    startsAt: at(-1), endsAt: at(1), organizer: 'Test club' }];
};

async function open(viewport = { width: 390, height: 844, isMobile: true, hasTouch: true }) {
  const context = await browser.createBrowserContext();
  const page = await context.newPage();
  page.errors = [];
  page.on('pageerror', e => page.errors.push(e.message));
  await page.evaluateOnNewDocument(() => { try { localStorage.setItem('nitw-map:tour', 'seen'); } catch {} });
  await page.setViewport(viewport);
  await page.setRequestInterception(true);
  page.on('request', request => {
    if (!request.url().startsWith('https://map-api.sdcnitw.in/files/events.json')) return request.continue();
    request.respond({ status: 200, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: JSON.stringify(feed()) });
  });
  await openMap(page, `${SITE}/index.html`);
  await page.waitForSelector('.event-marker');
  return page;
}
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
const shown = (page, id) => page.$eval(id, e => !e.hidden);

before(async () => {
  server = spawn('python3', ['-m', 'http.server', PORT], { stdio: 'ignore' });
  await wait(800);
  browser = await puppeteer.launch({
    executablePath: process.env.CHROMIUM_PATH ?? '/usr/bin/chromium-browser', headless: 'new',
    args: ['--no-sandbox', '--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader']
  });
});
after(async () => { await browser?.close(); server?.kill(); });

test('the bar is Map, Campus and a search circle, and Campus has no map behind it', async () => {
  const page = await open();
  assert.equal(await page.$eval('#tab-map', e => e.getAttribute('aria-current')), 'page');
  assert.equal(await shown(page, '#campus'), false);
  await page.$eval('#tab-campus', b => b.click());
  assert.equal(await shown(page, '#campus'), true);
  assert.equal(await page.$eval('#tab-campus', e => e.getAttribute('aria-current')), 'page');
  assert.equal(await page.$eval('#campus', e => getComputedStyle(e).backgroundColor !== 'rgba(0, 0, 0, 0)'), true);
  assert.equal(await page.$eval('#campus-title', e => e.textContent), 'Campus');
  await page.$eval('#tab-map', b => b.click());
  await page.waitForFunction(() => document.getElementById('campus').hidden, { timeout: 5000 });
  assert.equal(await page.$eval('#tab-map', e => e.getAttribute('aria-current')), 'page');
  assert.deepEqual(page.errors, []);
  await page.browserContext().close();
});

test('Campus has events, mess and coming soon, and a way to add an event', async () => {
  const page = await open();
  await page.$eval('#tab-campus', b => b.click());
  assert.equal(await shown(page, '#events-sheet'), true);
  assert.match(await page.$eval('#events-body', e => e.textContent), /Campus event/);
  assert.equal((await page.$$('#events-shelf .pcard')).length, 1);
  await page.click('[data-pane="mess-pane"]');
  assert.equal(await shown(page, '#mess-pane'), true);
  await page.waitForSelector('#mess-pane select', { timeout: 10000 });
  assert.deepEqual(await page.$$eval('#mess-pane option', os => os.map(o => o.textContent)), ['IFC A Mess', 'IFC B Mess', 'IFC C Mess', 'IFC D Mess (Krishna Mess)', 'Priyadarshini Mess'], 'the food courts and the hall mess');
  assert.equal(await shown(page, '#events-sheet'), false);
  await page.click('[data-pane="soon-pane"]');
  assert.match(await page.$eval('#soon-pane', e => e.textContent), /Shuttle tracking[\s\S]*Mobile data map/);
  assert.match(await page.$eval('#campus-add', e => e.getAttribute('href')), /events\/new/);
  await page.browserContext().close();
});

test('the phone back button leaves Campus for the map, not the site', async () => {
  const page = await open();
  await page.$eval('#tab-campus', b => b.click());
  await page.goBack();
  await page.waitForFunction(() => document.getElementById('campus').hidden, { timeout: 5000 });
  assert.equal(page.url().startsWith(`${SITE}/`), true);
  await page.browserContext().close();
});

test('an event opened from Campus shows over it and returns to it', async () => {
  const page = await open();
  await page.$eval('#tab-campus', b => b.click());
  await page.click('#events-body .pcard');
  assert.equal(await shown(page, '#event-sheet'), true);
  assert.equal(await shown(page, '#campus'), true);
  await page.$eval('#event-close', b => b.click());
  assert.equal(await shown(page, '#campus'), true);
  await page.browserContext().close();
});

test('the search circle opens search, with Directions and Categories inside', async () => {
  const page = await open();
  await page.click('#dock-search');
  assert.equal(await shown(page, '#search-sheet'), true);
  await page.click('#dock-route');
  assert.equal(await shown(page, '#route-sheet'), true);
  await page.$eval('#route-sheet [data-close]', b => b.click());
  await page.click('#dock-search');
  await page.click('#dock-cats');
  assert.equal(await shown(page, '#cat-sheet'), true);
  await page.browserContext().close();
});

test('opening directions from Campus goes back to the map', async () => {
  const page = await open();
  await page.$eval('#tab-campus', b => b.click());
  await page.evaluate(() => window.ui.openSheet('route-sheet'));
  await page.waitForFunction(() => document.getElementById('campus').hidden, { timeout: 5000 });
  assert.equal(await shown(page, '#route-sheet'), true);
  await page.browserContext().close();
});

test('on a wide screen the bar sits at the bottom centre', async () => {
  const page = await open({ width: 1280, height: 800 });
  const box = await page.$eval('#dock', e => { const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.bottom]; });
  assert.ok(Math.abs(box[0] - 640) < 2);
  assert.ok(box[1] > 700);
  await page.browserContext().close();
});

test('the Now tab lists the live event and the mess meals, fits a phone, and opens the event', async () => {
  const page = await open();
  await page.$eval('#tab-campus', b => b.click());
  await page.$eval('.seg [data-pane="now-pane"]', b => b.click());
  await page.waitForSelector('#now-pane .item');
  const heads = await page.$$eval('#now-pane .head h2', els => els.map(e => e.textContent));
  assert.ok(heads.includes('Happening now') && heads.includes('Mess'), heads.join());
  assert.equal(await page.$eval('#now-pane .item .main b', e => e.textContent), 'Campus event');
  assert.equal(await page.$eval('#now-pane .now-badge', e => e.textContent), 'LIVE');
  const seg = await page.$eval('#campus .seg', e => ({ wide: e.scrollWidth, room: e.clientWidth,
    rows: new Set([...e.children].map(b => b.getBoundingClientRect().top)).size }));
  assert.ok(seg.wide <= seg.room && seg.rows === 1, JSON.stringify(seg));
  await page.$eval('#now-pane button.item', b => b.click());
  await page.waitForFunction(() => !document.getElementById('event-sheet').hidden);
  assert.equal(await page.$eval('#event-title', e => e.textContent), 'Campus event');
  assert.deepEqual(page.errors, []);
  await page.browserContext().close();
});
