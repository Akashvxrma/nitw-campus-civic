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
  await page.goto(`${SITE}/index.html`, { waitUntil: 'networkidle0' });
  await new Promise(r => setTimeout(r, 5000));
});

after(async () => {
  await browser?.close();
  server?.kill();
});

const settle = (ms = 600) => new Promise(r => setTimeout(r, ms));
const routeFeatures = () => page.evaluate(() => map.querySourceFeatures('route').length);
const info = () => page.$eval('#route-info', e => e.textContent);
const pins = () => page.$$eval('.pin', els => els.map(e => e.className));

async function type(which, text) {
  await page.$eval(`#route-${which}`, (e, v) => { e.value = v; }, text);
  await page.$eval(`#route-${which}`, e => e.dispatchEvent(new Event('input')));
  await settle();
}
const pickFirst = () => page.$eval('#route-results button', el => el.click());

test('the map rests with no chrome but the dock', async () => {
  assert.ok(await page.$eval('#route-sheet', e => e.hidden));
  assert.ok(await page.$eval('#cat-sheet', e => e.hidden));
  assert.ok(await page.$eval('#result-card', e => e.hidden));
  assert.ok(!(await page.$eval('#dock', e => e.hidden)));
});

test('the dock opens directions', async () => {
  await page.$eval('#dock-route', b => b.click());
  await settle(400);
  assert.ok(!(await page.$eval('#route-sheet', e => e.hidden)));
});

test('typing shows ranked matches with their category', async () => {
  await type('to', 'lib');
  const results = await page.$$eval('#route-results button', els =>
    els.map(e => ({ name: e.querySelector('.result-name').textContent,
                    meta: e.querySelector('.result-meta').textContent })));
  assert.ok(results.length, 'no matches offered');
  assert.match(results[0].name, /lib/i);
  assert.ok(results[0].meta.length, 'no category line on a result');
});

test('choosing both ends draws a route and shows the result card', async () => {
  await type('from', 'Workshop');
  await pickFirst();
  await settle();
  await type('to', 'Mega Hostel');
  await pickFirst();
  await settle(900);

  await page.evaluate(() => window.ui.closeSheets());
  await settle();

  assert.ok(await routeFeatures() > 0, 'no route drawn');
  assert.ok(!(await page.$eval('#result-card', e => e.hidden)), 'result card stayed hidden');
  assert.match(await page.$eval('#result-distance', e => e.textContent), /\d+ m · \d+ min/);
  assert.match(await page.$eval('#result-ends', e => e.textContent), /Workshop.*Mega Hostel/);
});

test('both ends get a labelled pin', async () => {
  const classes = await pins();
  assert.ok(classes.some(c => c.includes('pin-from')), 'no A pin');
  assert.ok(classes.some(c => c.includes('pin-to')), 'no B pin');
  const labels = await page.$$eval('.pin text', els => els.map(e => e.textContent));
  assert.deepEqual(labels.sort(), ['A', 'B']);
});

test('pin touch targets meet the 44px minimum', async () => {
  const sizes = await page.$$eval('.pin', els =>
    els.map(e => { const b = e.getBoundingClientRect(); return Math.min(b.width, b.height); }));
  assert.ok(sizes.length > 0);
  for (const s of sizes) assert.ok(s >= 44, `pin is ${s}px`);
});

test('dragging a pin re-routes', async () => {
  const before = await page.$eval('#result-distance', e => e.textContent);
  const box = await page.$eval('.pin-to', el => {
    const b = el.getBoundingClientRect();
    return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
  });
  await page.mouse.move(box.x, box.y);
  await page.mouse.down();
  await page.mouse.move(box.x - 150, box.y - 110, { steps: 12 });
  await page.mouse.up();
  await settle(1000);

  const after = await page.$eval('#result-distance', e => e.textContent);
  assert.match(after, /\d+ m · \d+ min/);
  assert.notEqual(after, before, 'distance unchanged after dragging');
});

test('each travel mode reports its own time, or says there is none', async () => {
  await page.click('#result-edit');
  await settle(400);
  const etas = await page.$$eval('.eta', els => els.map(e => e.textContent.trim()));
  assert.equal(etas.length, 3);
  const shape = /^\d+ min · (\d+ m|\d+\.\d km)( \+ (walk|park))?$/;
  assert.ok(etas.every(e => shape.test(e) || e === '—'), `odd etas: ${etas}`);
  assert.ok(etas.some(e => shape.test(e)), 'no mode produced a time at all');
});

test('switching mode is reflected in the result card', async () => {
  await page.click('[data-travel="drive"]');
  await settle(1000);
  assert.match(await page.$eval('#result-hint', e => e.textContent), /Driving/);
  assert.equal(await page.$eval('[data-travel="drive"]', e => e.getAttribute('aria-pressed')), 'true');
  await page.click('[data-travel="walk"]');
  await settle(800);
  assert.match(await page.$eval('#result-hint', e => e.textContent), /Walking/);
});

test('an unknown name says so instead of failing silently', async () => {
  await type('to', 'zzz not a place zzz');
  assert.match(await info(), /No match/i);
});

test('pick mode sets an end from a map tap', async () => {
  await page.click('#pick-to');
  await settle(400);
  assert.ok(!(await page.$eval('#pick-hint', e => e.hidden)), 'no instruction shown while picking');
  assert.match(await page.$eval('#pick-hint-text', e => e.textContent), /Tap the map/i);
  assert.ok(await page.$eval('#route-sheet', e => e.hidden), 'sheet should slide away for picking');
  const box = await page.$eval('#map', el => {
    const b = el.getBoundingClientRect();
    return { x: b.x + b.width * 0.45, y: b.y + b.height * 0.5 };
  });
  await page.mouse.click(box.x, box.y);
  await settle();
  assert.equal(await page.$eval('#route-to', e => e.value), 'Dropped pin');
  assert.ok(await page.$eval('#pick-hint', e => e.hidden), 'hint stayed up after picking');
});

test('right click can set a route start and destination', async () => {
  await page.evaluate(() => navigation.clearAll());
  const canvas = await page.$('#map canvas');
  const box = await canvas.boundingBox();
  await page.mouse.click(box.x + box.width * .42, box.y + box.height * .48, { button: 'right' });
  assert.equal((await page.$$('.pin-context')).length, 1, 'right-click point is not marked');
  const menuSize = await page.$eval('#route-context', menu => {
    const box = menu.getBoundingClientRect(); return { width: box.width, height: box.height };
  });
  assert.ok(menuSize.height <= 48, `context menu is too tall: ${menuSize.height}`);
  assert.ok(menuSize.width <= 320, `context menu is too wide: ${menuSize.width}`);
  await page.click('#route-context [data-set="from"]');
  assert.equal(await page.$eval('#route-from', input => input.value), 'Dropped pin');
  assert.equal((await page.$$('.pin-context')).length, 0, 'temporary point remains after choosing start');

  await page.mouse.click(box.x + box.width * .58, box.y + box.height * .52, { button: 'right' });
  await page.click('#route-context [data-set="to"]');
  assert.equal(await page.$eval('#route-to', input => input.value), 'Dropped pin');
  assert.equal((await page.$$('.pin-from')).length, 1);
  assert.equal((await page.$$('.pin-to')).length, 1);
});

test('a spot can be shared as a meeting point, and the link opens with it as the destination', async () => {
  await page.evaluate(() => navigation.clearAll());
  await page.evaluate(() => {
    delete Navigator.prototype.share;
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async text => { window.__copied = text; } } });
  });
  const canvas = await page.$('#map canvas');
  const box = await canvas.boundingBox();
  await page.mouse.click(box.x + box.width * .5, box.y + box.height * .5, { button: 'right' });
  await page.click('#route-context [data-set="meet"]');
  await page.waitForFunction(() => window.__copied);
  const link = await page.evaluate(() => window.__copied);
  assert.match(link, /\/\?meet=79\.5\d+,17\.9\d+$/);
  assert.match(await page.$eval('#locate-note', e => e.textContent), /Meeting link copied/);

  await openMap(page, link);
  assert.equal(await page.$eval('#route-to', e => e.value), 'Meeting point');
  assert.equal((await page.$$('.pin-to')).length, 1);
  assert.match(await page.evaluate(() => location.search), /^\?meet=/);
});

test('a mobile long press opens the same marked route menu', async () => {
  const canvas = await page.$('#map canvas');
  const box = await canvas.boundingBox();
  const touch = await page.touchscreen.touchStart(
    box.x + box.width * .48,
    box.y + box.height * .46
  );
  await settle(650);
  assert.equal((await page.$$('#route-context')).length, 1, 'long press did not open route menu');
  assert.equal((await page.$$('.pin-context')).length, 1, 'long-pressed point is not marked');
  await touch.end();
  await page.click('#route-context [data-set="from"]');
  assert.equal((await page.$$('.pin-context')).length, 0);
});

test('clear removes the route, the pins and the card', async () => {
  await page.evaluate(() => window.ui.closeSheets());
  await settle(400);
  await page.click('#result-clear');
  await settle();
  assert.equal(await routeFeatures(), 0);
  assert.equal((await pins()).length, 0);
  assert.ok(await page.$eval('#result-card', e => e.hidden));
});

test('locate never fails silently', async () => {
  await page.evaluate(() =>
    Object.defineProperty(navigator, 'geolocation', { value: undefined, configurable: true }));
  await page.$eval('#dock-route', b => b.click());
  await settle(400);
  await page.click('#route-locate');
  await settle(1200);
  const message = (await info()).trim();
  assert.notEqual(message, '', 'Locate produced no feedback at all');
  assert.match(message, /geolocation|permission|https|locating/i, `unhelpful: "${message}"`);
});

test('hostel to library cycling avoids the pedestrian shortcut and car detour', async () => {
  const summary = await page.evaluate(() => {
    navigation.clearAll();
    const from = navigation.find('Ramaapa', 1)[0];
    const to = navigation.find('Central Library', 1)[0];
    navigation.place('from', from.coordinates, from.name, from);
    navigation.place('to', to.coordinates, to.name, to);
    document.querySelector('[data-travel="drive"]').click();
    const drive = navigation.state.route.distance;
    document.querySelector('[data-travel="cycle"]').click();
    const trip = navigation.state.route;
    return { drive, cycle: trip.distance, modes: trip.legs.map(l => l.mode),
      walking: trip.legs.at(-1).route.distance };
  });
  assert.deepEqual(summary.modes, ['cycle', 'walk']);
  assert.ok(summary.cycle < 1000, `cycle detour: ${summary.cycle} m`);
  assert.ok(summary.cycle < summary.drive, JSON.stringify(summary));
  assert.ok(summary.walking > 0 && summary.walking < 200, `route should finish on foot: ${JSON.stringify(summary)}`);
  await page.evaluate(() => {
    ui.closeSheets();
    map.fitBounds([[79.5295, 17.9795], [79.5365, 17.986]], { padding: 110, duration: 0 });
  });
  await settle(600);
  await page.screenshot({ path: '/tmp/campus-cycle-fixed.png' });
});

test('navigation reports the visitor position to listeners', async () => {
  await browser.defaultBrowserContext().overridePermissions(SITE, ['geolocation']);
  const located = await browser.newPage();
  await located.evaluateOnNewDocument(() => { try { localStorage.setItem('nitw-map:tour', 'seen'); } catch {} });
  await located.setGeolocation({ latitude: 17.9832, longitude: 79.5310, accuracy: 10 });
  await located.goto(`${SITE}/index.html`, { waitUntil: 'networkidle0' });
  await located.waitForFunction(() => window.navigation);
  await located.evaluate(() => {
    window.__heard = 0;
    window.navigation.onHere(() => { window.__heard++; });
    window.navigation.startLocation();
  });
  await located.waitForFunction(() => window.navigation.here(), { timeout: 15000 });
  const here = await located.evaluate(() => window.navigation.here());
  assert.equal(here.length, 2);
  assert.ok(Math.abs(here[0] - 79.5310) < 0.0004 && Math.abs(here[1] - 17.9832) < 0.0004, String(here));
  await located.setGeolocation({ latitude: 17.9840, longitude: 79.5320, accuracy: 10 });
  await located.waitForFunction(() => window.__heard >= 1, { timeout: 15000 });
  await located.close();
});

test('a fix far from campus forgets the last position and says so', async () => {
  await browser.defaultBrowserContext().overridePermissions(SITE, ['geolocation']);
  const located = await browser.newPage();
  await located.evaluateOnNewDocument(() => { try { localStorage.setItem('nitw-map:tour', 'seen'); } catch {} });
  await located.setGeolocation({ latitude: 17.9832, longitude: 79.5310, accuracy: 10 });
  await located.goto(`${SITE}/index.html`, { waitUntil: 'networkidle0' });
  await located.waitForFunction(() => window.navigation);
  await located.evaluate(() => { window.__last = 'unset'; window.navigation.onHere(c => { window.__last = c; }); window.navigation.startLocation(); });
  await located.waitForFunction(() => window.navigation.here(), { timeout: 15000 });
  await located.setGeolocation({ latitude: 17.385, longitude: 78.4867, accuracy: 10 });
  await located.waitForFunction(() => window.__last === null, { timeout: 15000 });
  assert.equal(await located.evaluate(() => window.navigation.here()), null);
  await located.close();
});
