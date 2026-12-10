import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import puppeteer from 'puppeteer-core';
import { openMap, PORT, SITE } from './open-map.js';

const POSTER = 'https://map-api.sdcnitw.in/files/posters/01LIST-aaaaaaaa.svg';
const SVG = '<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8"><rect width="8" height="8" fill="#2C6FF5"/></svg>';
let server, browser;

const feedFor = () => {
  const now = Date.now();
  const at = h => new Date(now + h * 3600e3).toISOString();
  return [
    { id: 'list-live', title: 'Verified browser performance', category: 'music', anchor: 'way/297170787',
      status: 'scheduled', startsAt: at(-1), endsAt: at(1), organizer: 'Test organizer' },
    { id: 'list-poster', title: 'Poster event', category: 'culture', anchor: 'way/297170785', status: 'scheduled',
      poster: POSTER, startsAt: at(-2), endsAt: at(2), organizer: 'Poster club' },
    { id: 'list-robo', title: 'Robo race', category: 'talk', anchor: 'way/297170785', status: 'scheduled',
      startsAt: at(-0.5), endsAt: at(3), organizer: 'Robotics Club' },
    { id: 'list-later', title: 'Later quiz', category: 'talk', anchor: 'way/297170787', status: 'scheduled',
      startsAt: at(3), endsAt: at(4), showFrom: at(-1), organizer: 'Quiz club' }
  ];
};
async function open(path = '/index.html', { located = false } = {}) {
  const context = await browser.createBrowserContext();
  if (located) await context.overridePermissions(SITE, ['geolocation']);
  const page = await context.newPage();
  page.errors = [];
  page.on('pageerror', e => page.errors.push(e.message));
  await page.evaluateOnNewDocument(() => { try { localStorage.setItem('nitw-map:tour', 'seen'); } catch {} });
  await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
  if (located) await page.setGeolocation({ latitude: 17.9832, longitude: 79.5310, accuracy: 10 });
  await page.setRequestInterception(true);
  page.on('request', request => {
    if (request.url() === POSTER) return request.respond({ status: 200, contentType: 'image/svg+xml', body: SVG });
    if (!request.url().startsWith('https://map-api.sdcnitw.in/files/events.json')) return request.continue();
    request.respond({ status: 200, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' },
      body: JSON.stringify(feedFor()) });
  });
  await openMap(page, `${SITE}${path}`);
  await new Promise(resolve => setTimeout(resolve, 2500));
  return page;
}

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



const cards = page => page.$$eval('#events-shelf .pcard', els => els.map(e => e.dataset.id));
const later = page => page.$$eval('#events-later .item', els => els.map(e => e.dataset.id));
const type = (page, selector, text) => page.$eval(selector, (e, value) => {
  e.value = value; e.dispatchEvent(new Event('input'));
}, text);
const openList = async page => {
  await page.waitForFunction(() => !document.getElementById('events-toggle').hidden, { timeout: 10000 });
  await page.$eval('#tab-campus', b => b.click());
  await page.waitForFunction(() => !document.getElementById('events-sheet').hidden);
};

test('Campus opens on its events', async () => {
  const page = await open();
  await openList(page);
  assert.equal(await page.$eval('#campus', e => e.hidden), false);
  assert.match(await page.$eval('.head h2', e => e.textContent), /Live now/);
  assert.deepEqual(await cards(page), ['list-poster', 'list-live', 'list-robo']);
  assert.deepEqual(await later(page), ['list-later']);
  await page.browserContext().close();
});

test('live cards open the event page and See all spreads them out', async () => {
  const page = await open();
  await openList(page);
  assert.equal(await page.$eval('#events-shelf', e => e.classList.contains('all')), false);
  await page.click('#events-all');
  assert.equal(await page.$eval('#events-shelf', e => e.classList.contains('all')), true);
  await page.click('#events-shelf [data-id="list-robo"]');
  assert.equal(await page.$eval('#event-sheet', e => e.hidden), false);
  assert.equal(await page.$eval('#event-title', e => e.textContent), 'Robo race');
  await page.browserContext().close();
});

test('a later event opens from its row', async () => {
  const page = await open();
  await openList(page);
  await page.click('#events-later [data-id="list-later"]');
  assert.equal(await page.$eval('#event-title', e => e.textContent), 'Later quiz');
  await page.browserContext().close();
});

test('the posters switch hides and shows the markers', async () => {
  const page = await open();
  await openList(page);
  const count = () => page.$$eval('.maplibregl-marker.event-marker', els => els.length);
  assert.ok(await count() > 0);
  await page.click('#events-posters');
  assert.equal(await count(), 0);
  await page.click('#events-posters');
  assert.ok(await count() > 0);
  await page.browserContext().close();
});

test('campus search lists events too, after places', async () => {
  const page = await open();
  await page.click('#dock-search');
  await type(page, '#search-input', 'robo');
  const hit = await page.$$eval('#search-results .search-result', els => els.map(e => [
    e.querySelector('.search-result-kind').textContent, e.querySelector('.result-meta').textContent, e.querySelector('.result-name').textContent]));
  const event = hit.find(([kind]) => kind === 'Event');
  assert.ok(event, JSON.stringify(hit));
  assert.equal(event[2], 'Robo race');
  assert.match(event[1], /Live/);
  await page.$$eval('#search-results .search-result', els => els.find(e => e.querySelector('.search-result-kind').textContent === 'Event').click());
  assert.equal(await page.$eval('#event-sheet', e => e.hidden), false);
  await page.click('#dock-search').catch(() => {});
  await page.evaluate(() => window.ui.closeSheets());
  await page.click('#dock-search');
  await type(page, '#search-input', 'library');
  assert.equal(await page.$eval('#search-results .search-result .search-result-kind', e => e.textContent), 'Place');
  await page.browserContext().close();
});
