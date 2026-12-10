import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import puppeteer from 'puppeteer-core';
import { PORT, SITE } from './open-map.js';

let server, browser;

before(async () => {
  server = spawn('python3', ['-m', 'http.server', PORT], { stdio: 'ignore' });
  await new Promise(r => setTimeout(r, 800));
  browser = await puppeteer.launch({
    executablePath: process.env.CHROMIUM_PATH ?? '/usr/bin/chromium-browser',
    headless: 'new',
    args: ['--no-sandbox', '--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader']
  });
});

after(async () => { await browser?.close(); server?.kill(); });

// Every geolocation request is recorded, and the watch callback is kept so a
// test can feed it a position of its choosing.
const fakeGeolocation = () => {
  window.__geo = { calls: 0, success: null, error: null };
  const watch = (success, error) => { window.__geo.calls++; window.__geo.success = success; window.__geo.error = error; return 1; };
  Object.defineProperty(navigator, 'geolocation', { configurable: true, value: {
    watchPosition: watch,
    getCurrentPosition: watch,
    clearWatch: () => {}
  } });
};

async function open(url, { intercept, viewport = { width: 1200, height: 900 }, tour = false } = {}) {
  const page = tour ? await (await browser.createBrowserContext()).newPage() : await browser.newPage();
  await page.setViewport(viewport);
  await page.evaluateOnNewDocument(fakeGeolocation);
  if (!tour) await page.evaluateOnNewDocument(() => { try { localStorage.setItem('nitw-map:tour', 'seen'); } catch {} });
  await page.evaluateOnNewDocument(() => { try { sessionStorage.setItem('nitw-map:rise', 'played'); } catch {} });
  if (intercept) {
    await page.setRequestInterception(true);
    page.on('request', request => {
      const body = intercept(request.url());
      return body === undefined ? request.continue()
        : request.respond({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
    });
  }
  const errors = [];
  const pending = new Map();
  page.on('request', r => pending.set(r, r.url()));
  page.on('requestfinished', r => pending.delete(r));
  page.on('requestfailed', r => pending.delete(r));
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('requestfailed', r => errors.push(`failed ${r.url()} ${r.failure()?.errorText}`));
  page.on('response', r => { if (r.status() >= 400) errors.push(`${r.status()} ${r.url()}`); });
  await page.goto(url, { waitUntil: 'networkidle0' });
  try {
    await page.waitForFunction(() => window.ui && document.getElementById('startup').hidden, { timeout: 30000 });
  } catch (e) {
    const startup = await page.$eval('#startup', el => el.textContent.trim()).catch(() => '?');
    const stuck = [...pending.values()].map(u => u.replace(`${SITE}/`, ''));
    throw new Error(`startup never finished: "${startup}" | ${errors.join(' | ') || 'no page errors'} | pending: ${stuck.join(', ') || 'none'}`);
  }
  return page;
}

test('opening the map does not ask for the visitor location', async () => {
  const page = await open(`${SITE}/index.html`);
  await new Promise(r => setTimeout(r, 1500));
  assert.equal(await page.evaluate(() => window.__geo.calls), 0,
    'location must wait until someone presses locate');
  await page.close();
});

test('building names are shown straight away', async () => {
  const page = await open(`${SITE}/index.html`);
  // Unset visibility means visible, so check what is on screen rather than the setting.
  assert.notEqual(await page.evaluate(() => map.getLayoutProperty('building-labels', 'visibility')), 'none');
  await page.evaluate(() => new Promise(resolve => map.loaded() && !map.isMoving() ? resolve() : map.once('idle', resolve)));
  const drawn = await page.evaluate(() => map.queryRenderedFeatures({ layers: ['building-labels'] }).length);
  assert.ok(drawn > 0, 'no building names are drawn on load');
  await page.close();
});

test('a shared link to a room still resolves after reload', async () => {
  const label = 'Seminar Hall (EEE) · Ground floor';
  const page = await open(`${SITE}/index.html?to=${encodeURIComponent(label)}`);
  assert.equal(await page.evaluate(() => navigation.state.to?.label ?? null), label);
  await page.close();
});

test('pressing locate starts the route from where you are', async () => {
  const page = await open(`${SITE}/index.html`);
  await page.evaluate(() => {
    const [a] = navigation.find('library', 1), [b] = navigation.find('mega hostel', 1);
    navigation.place('from', a.coordinates, a.name, a);
    navigation.place('to', b.coordinates, b.name, b);
  });
  await page.$eval('#route-locate', e => e.click());
  await page.evaluate(() => window.__geo.success({ coords: { longitude: 79.5315, latitude: 17.9838, accuracy: 18 }, timestamp: Date.now() }));
  await new Promise(r => setTimeout(r, 600));
  assert.equal(await page.evaluate(() => navigation.state.from?.label), 'My location');
  await page.close();
});

test('a GPS timeout does not stop tracking', async () => {
  const page = await open(`${SITE}/index.html`);
  await page.$eval('#route-locate', e => e.click());
  await page.evaluate(() => window.__geo.error({ code: 3, message: 'timeout' }));
  assert.equal(await page.$eval('#route-locate', e => e.getAttribute('aria-pressed')), 'true');
  assert.equal(await page.evaluate(() => window.__geo.calls), 1, 'still the one watch, never cancelled');
  await page.close();
});

test('a vague fix shows where you might be but does not move the route start', async () => {
  const page = await open(`${SITE}/index.html`);
  await page.$eval('#route-locate', e => e.click());
  await page.evaluate(() => window.__geo.success({ coords: { longitude: 79.5315, latitude: 17.9838, accuracy: 180 }, timestamp: Date.now() }));
  await new Promise(r => setTimeout(r, 400));
  assert.equal(await page.evaluate(() => navigation.state.from), null);
  assert.equal(await page.evaluate(() => !!map.getSource('me-accuracy')), true, 'the uncertainty circle is drawn');
  await page.close();
});

test('the result card and the mode row agree on the same trip', async () => {
  const page = await open(`${SITE}/index.html`);
  // A dropped pin on open ground 21 m off any way, so the trip has a dotted approach to count.
  await page.evaluate(() => {
    const [b] = navigation.find('library', 1);
    navigation.place('from', [79.5299, 17.98489], 'Dropped pin');
    navigation.place('to', b.coordinates, b.name, b);
  });
  const read = async () => page.evaluate(() => {
    const card = document.getElementById('result-distance').textContent;
    const row = document.querySelector(`[data-eta="${navigation.state.travel}"]`).textContent;
    const parts = text => ({
      minutes: Number(text.match(/(\d+) min/)?.[1]),
      metres: (m => m && (m[2] === 'km' ? Number(m[1]) * 1000 : Number(m[1])))(text.match(/([\d.]+) (km|m)\b/))
    });
    return { card, row, a: parts(card), b: parts(row), approach: navigation.state.route?.approachDistance ?? 0 };
  });
  const { card, row, a, b, approach } = await read();
  assert.ok(approach >= 1, `fixture needs an approach, got ${approach} m`);
  assert.equal(b.metres, a.metres, `card says "${card}" but the mode row says "${row}"`);
  assert.equal(b.minutes, a.minutes, `card says "${card}" but the mode row says "${row}"`);
  await page.close();
});

test('the map locate button shows you without touching the route', async () => {
  const page = await open(`${SITE}/index.html`);
  await page.$eval('#map-locate', e => e.click());
  await page.evaluate(() => window.__geo.success({ coords: { longitude: 79.5315, latitude: 17.9838, accuracy: 12 }, timestamp: Date.now() }));
  await new Promise(r => setTimeout(r, 800));
  assert.equal(await page.evaluate(() => navigation.state.from), null, 'the route start stays empty');
  assert.match(await page.$eval('#locate-note', e => e.textContent), /Located, within \d+ m/);
  const centre = await page.evaluate(() => map.getCenter().toArray());
  assert.ok(Math.abs(centre[0] - 79.5315) < 0.0005 && Math.abs(centre[1] - 17.9838) < 0.0005, `map centred on ${centre}`);
  await page.$eval('#map-locate', e => e.click());
  await new Promise(r => setTimeout(r, 200));
  assert.equal(await page.$eval('#map-locate', e => e.hasAttribute('data-compass')), true, 'a second press turns the map with you');
  await page.evaluate(() => window.dispatchEvent(Object.assign(new Event('deviceorientationabsolute'), { alpha: 270, absolute: true })));
  await page.waitForFunction(() => Math.abs(map.getBearing() - 90) < 1, { timeout: 5000 })
    .catch(() => assert.fail('facing east turns the map east'));
  await page.$eval('#map-locate', e => e.click());
  await new Promise(r => setTimeout(r, 600));
  assert.equal(await page.$eval('#map-locate', e => e.hasAttribute('data-compass')), false);
  // The map eases back to north; a slow software renderer can take a while.
  await page.waitForFunction(() => Math.abs(map.getBearing()) < 1, { timeout: 5000 })
    .catch(() => assert.fail('a third press puts north back up'));
  await page.close();
});

test('a start pinned inside a building leaves by a door', async () => {
  const page = await open(`${SITE}/index.html`);
  const result = await page.evaluate(async () => {
    const { data } = await import('./js/main.js');
    const hostel = data.buildings.features.find(f => f.properties.name === 'Mega Hostel');
    const doors = data.entrances.get(hostel.properties['@id']) ?? [];
    const [lib] = navigation.find('library', 1);
    navigation.place('from', [79.534463, 17.982656], 'Dropped pin');
    navigation.place('to', lib.coordinates, lib.name, lib);
    const start = navigation.state.from.coord;
    return { doors: doors.length, atDoor: doors.some(d => d[0] === start[0] && d[1] === start[1]) };
  });
  assert.ok(result.doors > 0, 'fixture needs a building with doors');
  assert.ok(result.atDoor, 'the route should start at one of the building doors');
  await page.close();
});

test('a GPS that is switched off asks for it to be turned on', async () => {
  const page = await open(`${SITE}/index.html`);
  await page.$eval('#map-locate', e => e.click());
  await page.evaluate(() => window.__geo.error({ code: 2, message: 'unavailable' }));
  assert.match(await page.$eval('#locate-note', e => e.textContent), /Turn on Location \(GPS\)/);
  await page.close();
});

test('on a phone the map buttons stay clear of the route card', async () => {
  const page = await open(`${SITE}/index.html`,
    { viewport: { width: 390, height: 844, isMobile: true, hasTouch: true } });
  await page.evaluate(() => {
    const [a] = navigation.find('library', 1), [b] = navigation.find('mega hostel', 1);
    navigation.place('from', a.coordinates, a.name, a);
    navigation.place('to', b.coordinates, b.name, b);
    ui.closeSheets?.();
  });
  await new Promise(r => setTimeout(r, 500));
  const box = await page.evaluate(() => {
    const card = document.getElementById('result-card');
    const controls = document.querySelector('.maplibregl-ctrl-bottom-left').getBoundingClientRect();
    return { hidden: card.hidden, cardTop: card.getBoundingClientRect().top, controlsBottom: controls.bottom };
  });
  assert.equal(box.hidden, false, 'fixture needs the route card showing');
  assert.ok(box.controlsBottom <= box.cardTop, `controls end at ${box.controlsBottom}, card starts at ${box.cardTop}`);
  await page.close();
});

test('a laptop that places you off campus says so and keeps the map on campus', async () => {
  const page = await open(`${SITE}/index.html`);
  const before = await page.evaluate(() => map.getCenter().toArray());
  await page.$eval('#map-locate', e => e.click());
  await page.evaluate(() => window.__geo.success({ coords: { longitude: 78.47, latitude: 17.38, accuracy: 20 }, timestamp: Date.now() }));
  await new Promise(r => setTimeout(r, 800));
  assert.match(await page.$eval('#locate-note', e => e.textContent), /km from campus/);
  assert.deepEqual(await page.evaluate(() => map.getCenter().toArray()), before);
  await page.close();
});

test('a stop on the way is visited and survives a shared link', async () => {
  const page = await open(`${SITE}/index.html`);
  const trip = await page.evaluate(() => {
    const [a] = navigation.find('library', 1), [b] = navigation.find('mega hostel', 1), [c] = navigation.find('sac', 1);
    navigation.place('from', a.coordinates, a.name, a);
    navigation.place('to', b.coordinates, b.name, b);
    const direct = navigation.state.route.distance;
    navigation.addStop(c.coordinates, c.name, c);
    const stop = navigation.state.via[0].coord;
    const passes = navigation.state.route.coordinates.some(p => Math.hypot(p[0] - stop[0], p[1] - stop[1]) < 0.0003);
    return { direct, via: navigation.state.route.distance, passes, url: location.search,
      card: document.getElementById('result-ends').textContent, legs: document.querySelectorAll('#result-legs li').length };
  });
  assert.ok(trip.via > trip.direct, `with a stop ${trip.via} m should beat direct ${trip.direct} m`);
  assert.ok(trip.passes, 'the route goes through the stop');
  assert.match(trip.card, /1 stop$/);
  assert.equal(trip.legs, 2);
  assert.match(trip.url, /via=/);

  const again = await open(`${SITE}/index.html${trip.url}`);
  assert.equal(await again.evaluate(() => navigation.state.via.length), 1);
  assert.ok(Math.abs(await again.evaluate(() => navigation.state.route.distance) - trip.via) < 1);
  await again.evaluate(() => navigation.removeStop(0));
  assert.ok(Math.abs(await again.evaluate(() => navigation.state.route.distance) - trip.direct) < 1);
  await again.close();
  await page.close();
});

const phone = { width: 390, height: 844, isMobile: true, hasTouch: true };

test('a first visit on a phone opens straight onto the map, with no guide', async () => {
  const page = await open(`${SITE}/index.html`, { viewport: phone, tour: true });
  await page.waitForFunction(() => window.ui && document.getElementById('startup').hidden);
  await new Promise(r => setTimeout(r, 1200));
  assert.equal(await page.$('#tour'), null);
  assert.equal(await page.$('#about-tour'), null);
  await page.close();
});

test('dragging a stop above the start makes it the new start', async () => {
  const page = await open(`${SITE}/index.html`, { viewport: phone });
  await page.evaluate(() => {
    const [a] = navigation.find('library', 1), [b] = navigation.find('mega hostel', 1), [c] = navigation.find('sac', 1);
    navigation.place('from', a.coordinates, a.name, a);
    navigation.place('to', b.coordinates, b.name, b);
    navigation.addStop(c.coordinates, c.name, c);
    ui.openSheet('route-sheet');
  });
  await new Promise(r => setTimeout(r, 600));
  const grip = await page.$('#route-vias .row-grip');
  const from = await page.$eval('#route-from', e => e.closest('.field').getBoundingClientRect().top + 10);
  const box = await grip.boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  for (let i = 1; i <= 8; i++) await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2 - i * (box.y - from) / 8);
  await page.mouse.up();
  await new Promise(r => setTimeout(r, 400));
  const order = await page.evaluate(() => [navigation.state.from.label, ...navigation.state.via.map(v => v.label), navigation.state.to.label]);
  assert.deepEqual(order, ["Student's Activity Center-SAC", 'Central Library, NITW', 'Mega Hostel']);
  assert.equal(await page.$eval('#route-from', e => e.value), "Student's Activity Center-SAC");
  await page.close();
});

test('arrow keys on a grip move that row, and an empty end is refused', async () => {
  const page = await open(`${SITE}/index.html`);
  await page.evaluate(() => {
    const [a] = navigation.find('library', 1), [b] = navigation.find('mega hostel', 1);
    navigation.place('from', a.coordinates, a.name, a);
    navigation.place('to', b.coordinates, b.name, b);
    navigation.addStop();
    ui.openSheet('route-sheet');
  });
  await page.focus('#route-from ~ .row-grip');
  await page.keyboard.press('ArrowDown');
  const order = await page.evaluate(() => [navigation.state.from?.label, navigation.state.via.map(v => v?.label ?? null), navigation.state.to?.label]);
  assert.deepEqual(order, ['Central Library, NITW', [null], 'Mega Hostel'], 'an empty stop cannot become the start');
  assert.match(await page.$eval('#route-info', e => e.textContent), /need a place/);
  await page.evaluate(() => navigation.removeStop(0));
  await page.focus('#route-to ~ .row-grip');
  await page.keyboard.press('ArrowUp');
  const flipped = await page.evaluate(() => [navigation.state.from.label, navigation.state.to.label]);
  assert.deepEqual(flipped, ['Mega Hostel', 'Central Library, NITW'], 'moving the destination up makes it the start');
  assert.equal(await page.evaluate(() => document.activeElement.getAttribute('aria-label')), 'Move start', 'focus follows the row');
  await page.close();
});

test('an empty start field offers your location and popular places, and hides the chips', async () => {
  const page = await open(`${SITE}/index.html`, { viewport: phone });
  await page.evaluate(() => ui.openSheet('route-sheet'));
  await page.focus('#route-from');
  const shown = await page.evaluate(() => ({
    rows: [...document.querySelectorAll('#route-results button .result-name')].map(e => e.textContent),
    title: document.querySelector('#route-results .results-title')?.textContent,
    chips: getComputedStyle(document.getElementById('needs')).display,
    swap: !!document.getElementById('swap')
  }));
  assert.equal(shown.rows[0], 'Your location');
  assert.equal(shown.rows[1], 'NITW Main Gate');
  assert.ok(shown.rows.includes('Times Square, NITW'));
  assert.equal(shown.title, 'Popular places');
  assert.equal(shown.chips, 'none', 'the amenity chips step aside while choosing');
  assert.equal(shown.swap, false, 'the swap button is gone');
  await page.click('#route-results button:nth-of-type(2)');
  assert.equal(await page.$eval('#route-from', e => e.value), 'NITW Main Gate');
  assert.equal(await page.$eval('#route-results', e => e.children.length), 0);
  assert.notEqual(await page.evaluate(() => getComputedStyle(document.getElementById('needs')).display), 'none');
  await page.close();
});

test('opening search with nothing typed shows popular places', async () => {
  const page = await open(`${SITE}/index.html`);
  await page.click('#dock-search');
  const names = await page.$$eval('#search-results .result-name', els => els.map(e => e.textContent));
  assert.equal(names[0], 'NITW Main Gate');
  assert.equal(names[1], 'Times Square, NITW');
  assert.match(await page.$eval('#search-info', e => e.textContent), /Popular places/);
  await page.close();
});

