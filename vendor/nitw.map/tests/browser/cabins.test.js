import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import puppeteer from 'puppeteer-core';
import { openMap, PORT, SITE } from './open-map.js';

const named = JSON.parse(readFileSync('data/raw/buildings.json', 'utf8')).features
  .filter(f => f.properties.building && f.properties.name);
const [A, B] = [named[0].properties, named.find(f => f.properties.name !== named[0].properties.name).properties];
const ROOMS = [
  { anchor: A['@id'], floor: 1, kind: 'cluster', name: 'Cluster B', cabins: [
    { room: 'C-11', teacher: 'Dr. A. Rao', wall: 'left' }, { room: 'C-12', teacher: 'Dr. R. Kumar', wall: 'left' },
    { room: 'C-13', teacher: 'Dr. S. Reddy', wall: 'front' }, { room: 'C-14', teacher: 'Dr. P. Naidu', wall: 'right' },
    { room: 'C-15', wall: 'right' }, { room: 'C-16', teacher: '<img src=x onerror="window.__xss=1">', wall: 'back' }] },
  { anchor: A['@id'], floor: 1, kind: 'cabin', room: 'C-20', teacher: 'Prof. K. V. Rao' },
  { anchor: B['@id'], floor: 0, kind: 'classroom', room: '101' },
  { anchor: A['@id'], floor: 2, kind: 'cluster', name: 'Long Wall', cabins: Array.from({ length: 8 },
    (_, i) => ({ room: `L-${i + 1}`, teacher: i === 6 ? 'Dr. Seventh Person' : `Dr. Person ${i + 1}`, wall: 'left' })) }
];

let server, browser, page;
const errors = [];
before(async () => {
  server = spawn('python3', ['-m', 'http.server', PORT], { stdio: 'ignore' });
  await new Promise(r => setTimeout(r, 800));
  browser = await puppeteer.launch({ executablePath: process.env.CHROMIUM_PATH ?? '/usr/bin/chromium-browser',
    headless: 'new', args: ['--no-sandbox', '--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader'] });
  page = await browser.newPage();
  await page.evaluateOnNewDocument(() => { try { localStorage.setItem('nitw-map:tour', 'seen'); } catch {} });
  page.on('pageerror', e => errors.push(e.message));
  await page.setRequestInterception(true);
  page.on('request', r => r.url().endsWith('/data/curated/rooms.json')
    ? r.respond({ contentType: 'application/json', body: JSON.stringify(ROOMS) }) : r.continue());
  await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
  await openMap(page);
});
after(async () => { await browser?.close(); server?.kill(); });

async function find(text) {
  await page.evaluate(() => window.ui.closeSheets());
  await page.click('#dock-search');
  await page.$eval('#search-input', (e, value) => { e.value = value; e.dispatchEvent(new Event('input')); }, text);
}
const body = () => page.$eval('#detail-body', e => e.textContent);

test('searching a teacher opens their cluster with the cabin marked', async () => {
  await find('kumar');
  assert.equal(await page.$eval('#search-results .result-name', e => e.textContent), 'Dr. R. Kumar');
  assert.equal(await page.$eval('#search-results .search-result-kind', e => e.textContent), 'Cabin');
  await page.click('#search-results .search-result');
  await page.waitForSelector('#detail-body .floor-plan');
  assert.equal((await page.$$('#detail-body .fp-cabin')).length, 6);
  const on = await page.$eval('#detail-body .cabin-on', e => e.textContent);
  assert.ok(on.includes('C-12') && on.includes('Dr. R. Kumar'));
  assert.equal(await page.$eval('#detail-name', e => e.textContent), 'C-12 · Dr. R. Kumar');
  assert.ok((await body()).includes('Cluster B: second cabin on your left as you walk in'));
  const spoken = await page.$$eval('#detail-body .floor-plan-list li', els => els.map(e => e.textContent));
  assert.equal(spoken.length, 6);
  assert.equal(spoken[1], 'C-12, Dr. R. Kumar, left wall, second from the door');
  assert.equal(await page.evaluate(() => window.__xss), undefined);
});

test('a building lists its cluster and personal cabins on the floor', async () => {
  await find(A.name);
  await page.click('#search-results .search-result');
  await page.waitForSelector('#detail-body .room');
  const chips = await page.$$eval('#detail-body .room', els => els.map(e => e.textContent));
  assert.ok(chips.includes('Cluster B · 6 cabins'), chips.join('|'));
  assert.ok(chips.includes('C-20 · Prof. K. V. Rao'), chips.join('|'));
  const cluster = (await page.$$('#detail-body .room'))[chips.indexOf('Cluster B · 6 cabins')];
  await cluster.click();
  await page.waitForSelector('#detail-body .floor-plan');
  assert.equal(await page.$('#detail-body .cabin-on'), null);
  assert.equal(await page.$eval('#detail-name', e => e.textContent), 'Cluster B');
});

test('buildings without clusters look as before', async () => {
  await find(B.name);
  await page.click('#search-results .search-result');
  await page.waitForSelector('#detail-body .room');
  assert.equal(await page.$('#detail-body .floor-plan'), null);
  assert.deepEqual(await page.$$eval('#detail-body .room', els => els.map(e => e.textContent)), ['101']);
});

test('a wall with many cabins still shows every one readably', async () => {
  await find('seventh person');
  await page.click('#search-results .search-result');
  await page.waitForSelector('#detail-body .floor-plan');
  const boxes = await page.$$eval('#detail-body .fp-cabin', els => els.map(e => {
    const r = e.getBoundingClientRect();
    return { w: r.width, h: r.height, clipped: e.scrollWidth > e.clientWidth + 1 };
  }));
  assert.equal(boxes.length, 8);
  for (const b of boxes) assert.ok(b.w >= 60 && b.h >= 28 && !b.clipped, JSON.stringify(b));
  assert.ok((await body()).includes('Long Wall: seventh cabin on your left as you walk in'));
});

test('a link to a teacher routes to their cabin', async () => {
  await openMap(page, `${SITE}/index.html?to=Dr.%20R.%20Kumar`);
  await page.waitForFunction(() => document.getElementById('route-to').value);
  assert.match(await page.$eval('#route-to', e => e.value), /Dr\. R\. Kumar/);
  assert.deepEqual(errors, []);
});
