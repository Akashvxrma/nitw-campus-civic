import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import puppeteer from 'puppeteer-core';
import { PORT, SITE } from './open-map.js';

// The review page lives on another origin, so a second server plays it.
const HARNESS_PORT = String(Number(PORT) + 2);
const mapUrl = `${SITE}/?preview=survey&admin-port=${HARNESS_PORT}`;
const harness = host => `http://${host}:${HARNESS_PORT}/preview-harness.html?map=${encodeURIComponent(mapUrl)}`;

const HALL = 'way/1015032898';
const CHANGES = [
  { file: 'places.json', op: 'add', record: { anchor: 'way/360991757', category: 'labs', short_name: 'CAI' } },
  { file: 'rooms.json', op: 'add', record: { anchor: HALL, floor: 0, kind: 'seminar', name: 'Preview Hall 9',
    at: [79.5297101, 17.9836162] } },
  { file: 'paths.json', op: 'add', record: { type: 'Feature', geometry: { type: 'LineString',
    coordinates: [[79.5321237, 17.9840837], [79.5323, 17.9843]] }, properties: { id: 'path-preview1', highway: 'footway', access: 'open' } } },
  { file: 'features.json', op: 'add', record: { type: 'Feature', geometry: { type: 'Point', coordinates: [79.5312, 17.9831] },
    properties: { id: 'bicycle_parking-preview', amenity: 'bicycle_parking', category: 'parking' } } }
];

let servers = [], browser;

before(async () => {
  servers = [spawn('python3', ['-m', 'http.server', PORT], { stdio: 'ignore' }),
    spawn('python3', ['-m', 'http.server', HARNESS_PORT, '-d', 'tests/fixtures'], { stdio: 'ignore' })];
  await new Promise(r => setTimeout(r, 800));
  browser = await puppeteer.launch({
    executablePath: process.env.CHROMIUM_PATH ?? '/usr/bin/chromium-browser',
    headless: 'new',
    args: ['--no-sandbox', '--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader']
  });
});

after(async () => {
  await browser?.close();
  for (const s of servers) s.kill();
});

async function framed(host) {
  const page = await browser.newPage();
  await page.setViewport({ width: 900, height: 700 });
  await page.goto(harness(host), { waitUntil: 'domcontentloaded' });
  const handle = await page.waitForSelector('iframe');
  const frame = await handle.contentFrame();
  await frame.waitForFunction(() => window.ui && document.getElementById('startup').hidden, { timeout: 30000 });
  return { page, frame };
}

test('the review page shows a survey merged into the real map, marked', async () => {
  const { page, frame } = await framed('localhost');
  assert.equal(await page.evaluate(() => window.readied), true);
  assert.match(await frame.$eval('.preview-banner', e => e.textContent), /Preview: not live yet/);
  assert.equal(await frame.$eval('#events-toggle', e => e.hidden), true, 'the preview shows no events');
  // From the source data, not the drawn tiles: after a focus the building may be out of view.
  const categoryOf = () => frame.evaluate(async () =>
    (await map.getSource('buildings').getData()).features.find(f => f.properties['@id'] === 'way/360991757')?.properties.category);
  const original = await categoryOf();

  await page.evaluate(changes => window.send({ type: 'survey-preview', changes }), CHANGES);
  await frame.waitForFunction(() => document.documentElement.dataset.preview === '4');
  await new Promise(r => setTimeout(r, 1200));
  const seen = await frame.evaluate(() => ({
    category: null,
    path: map.querySourceFeatures('paths').some(f => f.properties.id === 'path-preview1'),
    marks: map.querySourceFeatures('preview').map(f => f.geometry.type)
  }));
  assert.equal(await categoryOf(), 'labs');
  assert.ok(seen.path, 'the new path is drawn');
  for (const kind of ['Polygon', 'Point', 'LineString']) assert.ok(seen.marks.some(t => t.endsWith(kind)), kind);

  await page.evaluate(() => window.send({ type: 'survey-preview-focus', index: 1 }));
  await frame.waitForFunction(() => document.getElementById('detail-name')?.textContent.includes('Preview Hall 9'));

  // A second survey replaces the first without reloading the map.
  await frame.evaluate(() => { window.stillHere = true; });
  await page.evaluate(changes => window.send({ type: 'survey-preview', changes }), CHANGES.slice(2, 3));
  await frame.waitForFunction(() => document.documentElement.dataset.preview === '1');
  assert.equal(await frame.evaluate(() => window.stillHere), true);
  await new Promise(r => setTimeout(r, 800));
  assert.equal(await categoryOf(), original);
  // Every change removed: the marks go too.
  await page.evaluate(changes => window.send({ type: 'survey-preview', changes }), CHANGES.slice(1, 2));
  await frame.waitForFunction(() => document.documentElement.dataset.preview === '1');
  assert.equal(await frame.evaluate(() => map.getSource('preview').getData()
    .then(d => d.features.find(f => f.properties.label)?.properties.label)), 'Preview Hall 9');
  await page.evaluate(() => window.send({ type: 'survey-preview', changes: [] }));
  await frame.waitForFunction(() => document.documentElement.dataset.preview === '0');
  assert.equal(await frame.evaluate(() => map.getSource('preview').getData().then(d => d.features.length)), 0);

  assert.equal(await frame.evaluate(() => localStorage.length), 0, 'a preview stores nothing');
  assert.equal(frame.url(), mapUrl, 'the address is left alone');
  await page.close();
});

test('changes from any other origin are ignored', async () => {
  const { page, frame } = await framed('127.0.0.1');
  await page.evaluate(changes => window.send({ type: 'survey-preview', changes }), CHANGES);
  await new Promise(r => setTimeout(r, 1500));
  assert.equal(await frame.evaluate(() => document.documentElement.dataset.preview), undefined);
  assert.equal(await frame.evaluate(() => map.querySourceFeatures('preview').length), 0);
  await page.close();
});

test('a narrow preview flies to a change without covering it with the panel', async () => {
  const { page, frame } = await framed('localhost');
  await page.evaluate(() => { document.querySelector('iframe').style.width = '390px'; });
  await frame.waitForFunction(() => innerWidth === 390);
  await page.evaluate(changes => window.send({ type: 'survey-preview', changes }), CHANGES);
  await frame.waitForFunction(() => document.documentElement.dataset.preview === '4');
  await page.evaluate(() => window.send({ type: 'survey-preview-focus', index: 1 }));
  await frame.waitForFunction(() => {
    const at = map.project([79.5297101, 17.9836162]);
    return !map.isMoving() && map.getZoom() > 17.5 && at.x > 0 && at.x < innerWidth && at.y > 0 && at.y < innerHeight;
  }, { timeout: 10000 });
  assert.equal(await frame.$eval('#detail', e => e.hidden), true);
  await page.close();
});

test('a malformed change list is ignored', async () => {
  const { page, frame } = await framed('localhost');
  await page.evaluate(() => window.send({ type: 'survey-preview', changes: [{ file: '../../etc', record: {} }] }));
  await new Promise(r => setTimeout(r, 800));
  assert.equal(await frame.evaluate(() => document.documentElement.dataset.preview), undefined);
  await page.close();
});

// The harness puts the frame at the page's top left, so a spot on the map is clicked at its projected pixel.
async function tap(page, frame, at) {
  await frame.waitForFunction(() => !map.isMoving(), { timeout: 10000 });
  const { x, y } = await frame.evaluate(at => map.project(at), at);
  await page.mouse.click(x, y);
}
const OUTSIDE = [79.52985, 17.98372];
const INSIDE = [79.5298, 17.98361];

test('the reviewer moves a room by tapping inside its building', async () => {
  const { page, frame } = await framed('localhost');
  await page.evaluate(changes => window.send({ type: 'survey-preview', changes }), CHANGES);
  await frame.waitForFunction(() => document.documentElement.dataset.preview === '4');
  await page.evaluate(() => window.send({ type: 'survey-preview-pick', index: 1 }));
  await frame.waitForSelector('.preview-pick:not([hidden])');
  assert.match(await frame.$eval('.preview-pick', e => e.textContent), /Tap the new spot/);

  await tap(page, frame, OUTSIDE);
  await frame.waitForFunction(() => document.querySelector('.preview-pick').textContent.includes('outside'));
  assert.match(await frame.$eval('.preview-pick', e => e.textContent), /That's outside Seminar Hall Complex, tap inside it/);
  assert.deepEqual(await page.evaluate(() => window.picked), []);
  assert.equal(await frame.$eval('#detail', e => e.hidden), true, 'a pick tap opens nothing');

  await tap(page, frame, INSIDE);
  await page.waitForFunction(() => window.picked.length === 1);
  const [picked] = await page.evaluate(() => window.picked);
  assert.equal(picked.type, 'survey-preview-picked');
  assert.equal(picked.index, 1);
  assert.ok(Math.abs(picked.at[0] - INSIDE[0]) < 5e-6 && Math.abs(picked.at[1] - INSIDE[1]) < 5e-6, JSON.stringify(picked.at));
  assert.equal(await frame.$eval('.preview-pick', e => e.hidden), true);

  // Escape ends a pick without a point.
  await page.evaluate(() => window.send({ type: 'survey-preview-pick', index: 3 }));
  await frame.waitForSelector('.preview-pick:not([hidden])');
  await frame.focus('canvas');
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => window.picked.length === 2);
  assert.deepEqual((await page.evaluate(() => window.picked))[1], { type: 'survey-preview-pick-cancelled', index: 3 });
  assert.equal(await frame.$eval('.preview-pick', e => e.hidden), true);
  await page.close();
});

test('a feature point can go anywhere, and the hint has a cancel button', async () => {
  const { page, frame } = await framed('localhost');
  await page.evaluate(changes => window.send({ type: 'survey-preview', changes }), CHANGES);
  await frame.waitForFunction(() => document.documentElement.dataset.preview === '4');
  await page.evaluate(() => window.send({ type: 'survey-preview-pick', index: 3 }));
  await frame.waitForSelector('.preview-pick:not([hidden])');
  await tap(page, frame, [79.53125, 17.98312]);
  await page.waitForFunction(() => window.picked.length === 1);
  assert.equal((await page.evaluate(() => window.picked))[0].type, 'survey-preview-picked');
  await page.evaluate(() => window.send({ type: 'survey-preview-pick', index: 1 }));
  await frame.waitForSelector('.preview-pick:not([hidden])');
  await frame.click('.preview-pick button');
  await page.waitForFunction(() => window.picked.length === 2);
  assert.equal((await page.evaluate(() => window.picked))[1].type, 'survey-preview-pick-cancelled');
  await page.close();
});

test('a pick from any other origin is ignored', async () => {
  const { page, frame } = await framed('127.0.0.1');
  await page.evaluate(() => window.send({ type: 'survey-preview-pick', index: 0 }));
  await new Promise(r => setTimeout(r, 800));
  assert.equal(await frame.$('.preview-pick:not([hidden])'), null);
  await page.mouse.click(450, 350);
  await new Promise(r => setTimeout(r, 500));
  assert.deepEqual(await page.evaluate(() => window.picked), []);
  await page.close();
});
