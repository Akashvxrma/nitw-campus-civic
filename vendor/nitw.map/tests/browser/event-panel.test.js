import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import puppeteer from 'puppeteer-core';
import { openMap, PORT, SITE } from './open-map.js';

const POSTER = 'https://map-api.sdcnitw.in/files/posters/01PANEL-aaaaaaaa.svg';
const SVG = '<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8"><rect width="8" height="8" fill="#2C6FF5"/></svg>';
const HOSTILE = '<img src=x onerror="window.__x=1">';
let server, browser;

const feed = () => {
  const now = Date.now();
  const at = (h) => new Date(now + h * 3600e3).toISOString();
  return [
    { id: 'panel-live', title: 'Verified browser performance', category: 'music', anchor: 'way/297170787',
      room: 'Seminar Hall (E&TC)', status: 'scheduled', startsAt: at(-1), endsAt: at(1), organizer: 'Test organizer',
      description: 'Bring a friend.' },
    { id: 'panel-poster', title: 'Poster event', category: 'culture', anchor: 'way/297170785', status: 'scheduled',
      poster: POSTER, startsAt: at(-1), endsAt: at(1), organizer: 'Poster club' },
    { id: 'panel-hostile', title: HOSTILE, category: 'talk', anchor: 'way/297170785', status: 'scheduled',
      startsAt: at(-1), endsAt: at(1), organizer: HOSTILE, description: HOSTILE }
  ];
};

async function open(path = '/index.html', { located = false, viewport = { width: 390, height: 844, isMobile: true, hasTouch: true } } = {}) {
  const context = await browser.createBrowserContext();
  if (located) await context.overridePermissions(SITE, ['geolocation']);
  const page = await context.newPage();
  page.errors = [];
  page.on('pageerror', e => page.errors.push(e.message));
  await page.evaluateOnNewDocument(() => { try { localStorage.setItem('nitw-map:tour', 'seen'); } catch {} });
  await page.setViewport(viewport);
  if (located) await page.setGeolocation({ latitude: 17.9832, longitude: 79.5310, accuracy: 10 });
  await page.setRequestInterception(true);
  page.on('request', request => {
    if (request.url() === POSTER) return request.respond({ status: 200, contentType: 'image/svg+xml', body: SVG });
    if (!request.url().startsWith('https://map-api.sdcnitw.in/files/events.json')) return request.continue();
    request.respond({ status: 200, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' },
      body: JSON.stringify(feed()) });
  });
  await openMap(page, `${SITE}${path}`);
  await page.waitForSelector('.event-marker');
  await new Promise(resolve => setTimeout(resolve, 1200));
  return page;
}

const showEvent = (page, id) => page.evaluate(id =>
  window.ui.showEvent(window.eventLayer.panelEvents.find(e => e.id === id)), id);
const luminance = rgb => {
  const [r, g, b] = rgb.match(/\d+/g).map(Number);
  return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
};

before(async () => {
  server = spawn('python3', ['-m', 'http.server', PORT], { stdio: 'ignore' });
  await new Promise(resolve => setTimeout(resolve, 800));
  browser = await puppeteer.launch({
    executablePath: process.env.CHROMIUM_PATH ?? '/usr/bin/chromium-browser',
    headless: 'new',
    args: ['--no-sandbox', '--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader']
  });
});

after(async () => { await browser?.close(); server?.kill(); });

test('an event opens its own light page, not the building panel', async () => {
  const page = await open();
  await page.evaluate(() => { document.documentElement.dataset.theme = 'light'; });
  await page.$eval('.event-disco-button', b => b.click());
  // Neighbouring posters share a stack until the map is close; the first tap only spreads it.
  if (await page.$eval('#event-sheet', e => e.hidden)) await page.$eval('.event-disco-button', b => b.click());
  assert.equal(await page.$eval('#event-sheet', e => e.hidden), false);
  assert.equal(await page.$eval('#detail', e => e.hidden), true);
  assert.equal(await page.$eval('#event-title', e => e.textContent), 'Verified browser performance');
  assert.match(await page.$eval('#event-status', e => e.textContent), /^LIVE · ENDS /);
  assert.equal(await page.$eval('#event-status', e => getComputedStyle(e).color), 'rgb(201, 37, 44)', 'LIVE is red');
  assert.match(await page.$eval('#event-club', e => e.textContent), /Test organizer/);
  assert.match(await page.$eval('#event-where-sub', e => e.textContent), /Seminar Hall/);
  assert.equal(await page.$eval('#event-about', e => e.textContent), 'Bring a friend.');
  assert.equal(await page.$eval('#event-walk', e => e.textContent.trim()), 'Directions');
  assert.doesNotMatch(await page.$eval('#event-sheet', e => e.textContent), /Route here/);
  assert.ok(luminance(await page.$eval('#event-sheet', e => getComputedStyle(e).backgroundColor)) > 0.6, 'a light page on the light map');
  await page.browserContext().close();
});

test('the poster tints the page and opens full screen', async () => {
  const page = await open();
  await showEvent(page, 'panel-poster');
  assert.match(await page.$eval('.event-backdrop', e => e.style.backgroundImage), /01PANEL-aaaaaaaa\.svg/);
  await page.click('#event-poster');
  assert.equal(await page.$eval('#event-poster-view', e => e.hidden), false);
  await page.keyboard.press('Escape');
  assert.equal(await page.$eval('#event-poster-view', e => e.hidden), true);
  assert.equal(await page.$eval('#event-sheet', e => e.hidden), false, 'Escape closes only the poster first');
  await page.browserContext().close();
});

test('the page opens at full height on a phone and the grip folds it to half and back', async () => {
  const page = await open();
  await showEvent(page, 'panel-poster');
  await new Promise(resolve => setTimeout(resolve, 600));
  const full = await page.$eval('#event-sheet', e => [e.classList.contains('peek'), e.getBoundingClientRect().height]);
  assert.equal(full[0], false);
  assert.ok(full[1] >= 844 * 0.85, `full height ${full[1]}`);
  await page.click('#event-grip');
  await page.waitForFunction(() => document.getElementById('event-sheet').getBoundingClientRect().height <= 844 * 0.6, { timeout: 5000 });
  assert.equal(await page.$eval('#event-sheet', e => e.classList.contains('peek')), true);
  await page.click('#event-grip');
  await page.waitForFunction(() => document.getElementById('event-sheet').getBoundingClientRect().height >= 844 * 0.85, { timeout: 5000 });
  await page.browserContext().close();
});

test('the walk pill shows minutes once the visitor is located', async () => {
  const page = await open('/index.html', { located: true });
  await page.waitForFunction(() => window.navigation.here(), { timeout: 15000 });
  await showEvent(page, 'panel-poster');
  assert.match(await page.$eval('#event-walk', e => e.textContent.trim()), /^\d+ min walk$/);
  await page.click('#event-walk');
  assert.equal(await page.$eval('#route-sheet', e => e.hidden), false);
  await page.browserContext().close();
});

test('a link opens that event, and an unknown one opens nothing', async () => {
  const page = await open('/index.html?event=panel-poster');
  await page.waitForFunction(() => !document.getElementById('event-sheet').hidden, { timeout: 10000 });
  assert.equal(await page.$eval('#event-title', e => e.textContent), 'Poster event');
  await page.browserContext().close();
  const lost = await open('/index.html?event=nope');
  assert.equal(await lost.evaluate(() => ['event-sheet', 'detail', 'search-sheet'].every(id => document.getElementById(id).hidden)), true);
  assert.deepEqual(lost.errors, []);
  await lost.browserContext().close();
});

test('organiser text stays text', async () => {
  const page = await open();
  await showEvent(page, 'panel-hostile');
  assert.equal(await page.$eval('#event-title', e => e.textContent), HOSTILE);
  assert.match(await page.$eval('#event-club', e => e.textContent), /<img/);
  assert.equal(await page.$eval('#event-about', e => e.textContent), HOSTILE);
  assert.equal(await page.evaluate(() => window.__x), undefined);
  await page.browserContext().close();
});

test('an open panel closes when its event ends', async () => {
  const page = await open();
  await showEvent(page, 'panel-live');
  await page.evaluate(() => window.__applyEvents(new Date(Date.now() + 2 * 3600e3)));
  assert.equal(await page.$eval('#event-sheet', e => e.hidden), true);
  await page.browserContext().close();
});

test('on a wide screen no name plate covers the event poster', async () => {
  const page = await open('/index.html', { viewport: { width: 1440, height: 900 } });
  await showEvent(page, 'panel-poster');
  await new Promise(resolve => setTimeout(resolve, 600));
  assert.equal((await page.$$('.roof-plate')).length, 0);
  await page.browserContext().close();
});

test('an ending event does not close the route it led to', async () => {
  const page = await open();
  await showEvent(page, 'panel-live');
  await page.click('#event-walk');
  assert.equal(await page.$eval('#route-sheet', e => e.hidden), false);
  await page.evaluate(() => window.__applyEvents(new Date(Date.now() + 2 * 3600e3)));
  assert.equal(await page.$eval('#route-sheet', e => e.hidden), false);
  await page.browserContext().close();
});
