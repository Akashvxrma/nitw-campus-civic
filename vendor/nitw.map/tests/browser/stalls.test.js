import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import puppeteer from 'puppeteer-core';
import { openMap, PORT } from './open-map.js';

const day = offset => new Date(Date.now() + 5.5 * 3600e3 + offset * 86400e3).toISOString().slice(0, 10);
const square = ([x, y], d = 0.00016) => ({ type: 'Polygon',
  coordinates: [[[x, y], [x + d, y], [x + d, y + d], [x, y + d], [x, y]]] });
const middle = ([x, y], d = 0.00016) => [x + d * 0.4, y + d * 0.4];
const ROBOTICS = [79.5296, 17.9839], QUIZ = [79.5292, 17.9839], OLD = [79.5295, 17.9835];
const FEATURES = { type: 'FeatureCollection', features: [
  { type: 'Feature', geometry: square(ROBOTICS), properties: { id: 'stall-robo', amenity: 'stall', name: 'Robotics stall',
    since: day(0), until: day(1), surveyed: day(0), osm: 'pending' } },
  { type: 'Feature', geometry: square(QUIZ), properties: { id: 'stall-quiz', amenity: 'stall', name: 'Quiz stall',
    category: 'food', since: day(-1), until: day(0), note: 'Snacks too', surveyed: day(0), osm: 'pending' } },
  { type: 'Feature', geometry: square(OLD), properties: { id: 'stall-old', amenity: 'stall', name: 'Old stall',
    since: day(-9), until: day(-8), surveyed: day(-9), osm: 'pending' } },
  { type: 'Feature', geometry: { type: 'Point', coordinates: [79.5294, 17.9845] },
    properties: { id: 'drinking_water-1', amenity: 'drinking_water', name: 'Fest water', surveyed: day(0), osm: 'pending' } }
] };
let server, browser, page;

before(async () => {
  server = spawn('python3', ['-m', 'http.server', PORT], { stdio: 'ignore' });
  await new Promise(resolve => setTimeout(resolve, 800));
  browser = await puppeteer.launch({
    executablePath: process.env.CHROMIUM_PATH ?? '/usr/bin/chromium-browser',
    headless: 'new',
    args: ['--no-sandbox', '--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader']
  });
  page = await browser.newPage();
  await page.evaluateOnNewDocument(() => { try { localStorage.setItem('nitw-map:tour', 'seen'); } catch {} });
  await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
  await page.setRequestInterception(true);
  page.on('request', request => {
    const url = request.url();
    if (url.endsWith('/data/curated/features.json')) {
      return request.respond({ status: 200, contentType: 'application/json', body: JSON.stringify(FEATURES) });
    }
    if (!url.startsWith('https://map-api.sdcnitw.in/files/events.json')) return request.continue();
    const now = Date.now();
    const event = (id, title, anchor) => ({ id, title, category: 'talk', anchor, status: 'scheduled',
      startsAt: new Date(now - 3600000).toISOString(), endsAt: new Date(now + 3600000).toISOString(), organizer: 'Robotics Club' });
    request.respond({ status: 200, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' },
      body: JSON.stringify([event('at-stall', 'Robo race', 'stall-robo'), event('at-old', 'Gone talk', 'stall-old')]) });
  });
  await openMap(page);
  await page.waitForSelector('.event-marker');
  await page.evaluate(([x, y]) => window.map.jumpTo({ center: [x, y], zoom: 18.4, pitch: 0, bearing: 0 }), ROBOTICS);
  await page.waitForFunction(() => window.map.loaded() && !window.map.isMoving()
    && window.map.queryRenderedFeatures({ layers: ['feature-stall-3d'] }).length > 0);
});

after(async () => { await browser?.close(); server?.kill(); });

const rendered = layers => page.evaluate(ids => [...new Set(window.map.queryRenderedFeatures({ layers: ids })
  .map(f => f.properties.id))].sort(), layers);
// Closing a panel eases the camera back, so wait for it, then look straight down at the target.
const centre = async at => {
  await page.waitForFunction(() => !window.map.isMoving());
  await page.evaluate(([x, y]) => window.map.jumpTo({ center: [x, y], zoom: 18.4, pitch: 0, bearing: 0 }), at);
  await page.waitForFunction(() => window.map.loaded() && !window.map.isMoving());
};
const pixel = at => page.evaluate(([x, y]) => {
  const p = window.map.project([x, y]), c = window.map.getCanvas().getBoundingClientRect();
  return { x: p.x + c.x, y: p.y + c.y };
}, at);

test('visible stalls and other features are drawn and named; a stall past its dates is not', async () => {
  assert.deepEqual(await rendered(['feature-stall-3d']), ['stall-quiz', 'stall-robo']);
  assert.deepEqual(await rendered(['feature-circle']), ['drinking_water-1']);
  await page.waitForFunction(() => window.map.queryRenderedFeatures({ layers: ['feature-area-labels', 'feature-point-labels'] }).length >= 3);
  const names = await page.evaluate(() => [...new Set(window.map.queryRenderedFeatures(
    { layers: ['feature-area-labels', 'feature-point-labels'] }).map(f => f.properties.label))].sort());
  assert.deepEqual(names, ['Fest water', 'Quiz stall', 'Robotics stall']);
});

test('an event at a stall stands on the stall, and one at an expired stall is not drawn', async () => {
  assert.equal((await page.$$('.event-marker')).length, 1);
  assert.equal(await page.$eval('.event-marker', e => e.getAttribute('aria-label')), 'Live event: Robo race');
  const foot = () => page.$eval('.event-marker', e => {
    const r = e.getBoundingClientRect();
    return { x: r.x + r.width / 2, y: r.bottom };
  });
  let a = await foot(), b;
  for (;;) {
    await page.waitForFunction(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => r(true)))));
    b = await foot();
    if (Math.hypot(a.x - b.x, a.y - b.y) < 0.5) break;
    a = b;
  }
  const ring = square(ROBOTICS).coordinates[0];
  const at = [ring.reduce((s, c) => s + c[0], 0) / ring.length, ring.reduce((s, c) => s + c[1], 0) / ring.length];
  const p = await pixel(at);
  assert.ok(Math.hypot(b.x - p.x, b.y - p.y) < 4, `marker foot ${JSON.stringify(b)} is off the stall ${JSON.stringify(p)}`);
});

test('the event panel names the stall and the highlight is the stall itself', async () => {
  await page.click('.event-marker');
  assert.equal(await page.$eval('#event-title', e => e.textContent), 'Robo race');
  assert.equal(await page.$eval('#event-where-big', e => e.textContent), 'Robotics stall');
  assert.match(await page.$eval('#event-where-sub', e => e.textContent), /^near /);
  const lit = await page.evaluate(() => [...new Set(window.map.queryRenderedFeatures({ layers: ['live-event-venue-fill'] })
    .map(f => f.properties.id ?? f.properties['@id']))]);
  assert.deepEqual(lit, ['stall-robo']);
  await page.keyboard.press('Escape');
});

test('tapping a stall opens its panel with its dates and events', async () => {
  await centre(QUIZ);
  const quiz = await pixel(middle(QUIZ));
  await page.mouse.click(quiz.x, quiz.y);
  await page.waitForFunction(() => !document.getElementById('detail').hidden);
  assert.equal(await page.$eval('#detail-name', e => e.textContent), 'Quiz stall');
  assert.match(await page.$eval('#detail-meta', e => e.textContent), /Stall · \d/);
  assert.match(await page.$eval('#detail-body', e => e.textContent), /Snacks too/);
  await page.keyboard.press('Escape');

  await centre(ROBOTICS);
  const robo = await pixel([ROBOTICS[0] + 0.00013, ROBOTICS[1] + 0.00003]);
  await page.mouse.click(robo.x, robo.y);
  await page.waitForFunction(() => !document.getElementById('detail').hidden);
  assert.equal(await page.$eval('#detail-name', e => e.textContent), 'Robotics stall');
  assert.equal(await page.$eval('#detail-body .live-event-row', e => e.textContent.includes('Robo race')), true);
  await page.click('#detail-body .live-event-row');
  assert.equal(await page.$eval('#event-title', e => e.textContent), 'Robo race');
  await page.keyboard.press('Escape');
});

test('a search hit for a stall opens the same panel', async () => {
  await page.click('#dock-search');
  await page.$eval('#search-input', input => { input.value = 'Quiz stall'; input.dispatchEvent(new Event('input')); });
  await page.click('#search-results .search-result');
  await page.waitForFunction(() => document.getElementById('detail-name').textContent === 'Quiz stall');
  assert.match(await page.$eval('#detail-meta', e => e.textContent), /Stall/);
  await page.keyboard.press('Escape');
});

test('a stall is a grey box one storey high, labelled with just its number', async () => {
  const layer = await page.evaluate(() => ({ type: window.map.getLayer('feature-stall-3d').type,
    height: window.map.getPaintProperty('feature-stall-3d', 'fill-extrusion-height') }));
  assert.equal(layer.type, 'fill-extrusion');
  assert.equal(layer.height.at(-1), 3.2);
  const labels = await page.evaluate(() => window.map.getSource('curated-features')._data?.features?.map(f => f.properties.label) ?? []);
  assert.ok(labels.length === 0 || labels.every(l => !/^stall\s/i.test(l)), 'no "Stall" word in a label');
});

test('a stall with a live event is lit, the others stay grey', async () => {
  const lit = await page.evaluate(() => window.map.querySourceFeatures('curated-features')
    .filter(f => f.properties.stall && f.properties.hasEvent).map(f => f.properties.id));
  assert.deepEqual([...new Set(lit)], ['stall-robo']);
});
