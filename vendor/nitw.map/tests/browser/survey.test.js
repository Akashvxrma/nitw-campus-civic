import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import puppeteer from 'puppeteer-core';
import { PORT, SITE } from './open-map.js';
import { answerGoogle, credential } from './survey-signin.js';

// The shipped page at /survey/, and the private survey.html when a maintainer has one.
const pages = [['survey/index.html', 'survey/'], ['survey.html', 'survey.html']].filter(([file]) => existsSync(file));

let server, browser, page, box;

for (const [, path] of pages) describe(path, () => {
  before(async () => {
    server = spawn('python3', ['-m', 'http.server', PORT], { stdio: 'ignore' });
    await new Promise(r => setTimeout(r, 800));
    browser = await puppeteer.launch({
      executablePath: process.env.CHROMIUM_PATH ?? '/usr/bin/chromium-browser',
      headless: 'new',
      args: ['--no-sandbox', '--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader']
    });
    page = await browser.newPage();
    await page.setViewport({ width: 500, height: 900, isMobile: true, hasTouch: true });
    // The shipped page sits behind Google sign-in; fake it so the tool opens.
    const google = { token: credential('surveyor@student.nitw.ac.in'), me: 200 };
    await page.setRequestInterception(true);
    page.on('request', request => answerGoogle(request, google) || request.continue());
    await page.goto(`${SITE}/${path}`, { waitUntil: 'domcontentloaded' });
    await page.evaluate(() => localStorage.clear());
    await load();
    box = await page.$eval('#map', el => {
      const b = el.getBoundingClientRect();
      return { x: b.x, y: b.y, w: b.width, h: b.height };
    });
  });

  after(async () => {
    await browser?.close();
    server?.kill();
  });

  const settle = (ms = 500) => new Promise(r => setTimeout(r, ms));
  // CI renders in software; wait for the buildings rather than a fixed pause.
  // With interception on, Chromium now and then never finishes one of the map's requests: load again.
  const load = async () => {
    for (let attempt = 1; ; attempt++) {
      await page.goto(`${SITE}/${path}`, { waitUntil: 'domcontentloaded' });
      await signIn();
      if (await mapReady().then(() => true, () => false)) return;
      if (attempt === 3) throw new Error('the survey map did not load after 3 tries');
    }
  };
  const mapReady = async () => {
    await page.waitForFunction(() => window.map?.loaded?.() && map.querySourceFeatures('buildings').length > 0,
      { timeout: 40000 });
    await settle(1000);
  };
  const signIn = async () => {
    if (path !== 'survey/') return;
    await page.waitForSelector('#gsi .fake-gsi');
    await page.click('#gsi .fake-gsi');
    await page.waitForSelector('#map');
  };
  const tap = (dx, dy) => page.mouse.click(box.x + box.w * dx, box.y + box.h * dy);
  const stored = () => page.evaluate(() => JSON.parse(localStorage.getItem('nitw-survey')) || {});
  const shown = sel => page.$eval(sel, e => e.getClientRects().length > 0);
  const mode = async m => {
    if (!(await shown(`button[data-mode="${m}"]`))) await page.click('#more');
    await page.click(`button[data-mode="${m}"]`); await settle(300);
  };
  const pick = (group, value) => page.click(`#${group} [data-value="${value}"]`);
  const details = async () => { if (!(await shown('#name'))) await page.click('#more-details'); };
  const openTools = async () => { if (!(await shown('#export'))) await page.click('#tools-open'); await settle(200); };
  const closeTools = async () => { if (await shown('#export')) await page.keyboard.press('Escape'); await settle(200); };

  async function tapABuilding(id = null) {
    const point = await page.evaluate((b, id) => {
      // The bottom bar covers the lower part of the map, so pick a building in the open part.
      const centre = f => {
        const ring = f.geometry.type === 'Polygon' ? f.geometry.coordinates[0] : f.geometry.coordinates[0][0];
        return map.project([ring.reduce((s, c) => s + c[0], 0) / ring.length, ring.reduce((s, c) => s + c[1], 0) / ring.length]);
      };
      const named = map.querySourceFeatures('buildings').filter(x => x.properties.building && x.properties.name);
      const f = id ? named.find(x => x.properties['@id'] === id)
        : named.find(x => { const p = centre(x); return p.y > b.h * 0.15 && p.y < b.h * 0.6 && p.x > 40 && p.x < b.w - 40; });
      if (id) map.jumpTo({ center: map.unproject(centre(f)), offset: [0, -b.h * 0.25] });
      const p = centre(f);
      return { x: b.x + p.x, y: b.y + p.y, name: f.properties.name, id: f.properties['@id'] };
    }, box, id);
    await page.mouse.click(point.x, point.y);
    await settle();
    return point;
  }

  test('all five record types are offered, the common two up front', async () => {
    const up = await page.$$eval('#modes [data-mode]', els => els.filter(e => e.getClientRects().length).map(e => e.dataset.mode));
    assert.deepEqual(up, ['place', 'room']);
    await page.click('#more');
    for (const m of ['path', 'feature', 'construction']) assert.ok(await shown(`button[data-mode="${m}"]`), m);
    await page.click('button[data-mode="path"]');
    assert.equal(await page.$eval('#more', e => e.textContent.trim()), 'Path ▾');
    await mode('place');
    assert.equal(await page.$eval('#more', e => e.textContent.trim()), 'More ▾');
  });

  test('the map fills the screen and laptop tools wait in the menu', async () => {
    const vh = await page.evaluate(() => innerHeight);
    assert.ok(box.h >= vh * 0.9, `map is ${box.h}px of ${vh}px`);
    for (const id of ['#export', '#clear', '#photo-import-open']) assert.equal(await shown(id), false, id);
    await openTools();
    for (const id of ['#export', '#clear', '#photo-import-open']) assert.ok(await shown(id), id);
    await closeTools();
    assert.equal(await shown('#export'), false);
  });

  test('every control meets the 44px touch minimum', async () => {
    const small = () => page.$$eval('button, select, input:not([type=checkbox])', els =>
      els.filter(e => e.getClientRects().length)
        .map(e => ({ tag: e.id || e.textContent.trim(), h: Math.round(e.getBoundingClientRect().height) }))
        .filter(e => e.h > 0 && e.h < 44));
    assert.deepEqual(await small(), []);
    await page.click('#more');
    assert.deepEqual(await small(), []);
    await page.keyboard.press('Escape');
    await openTools();
    assert.deepEqual(await small(), []);
    await closeTools();
  });

  test('the form opens over the map and closes on cancel', async () => {
    await mode('place');
    await tapABuilding();
    assert.ok(await shown('#form'));
    const sheet = await page.$eval('#sheet', e => e.getBoundingClientRect().height);
    assert.ok(sheet <= (await page.evaluate(() => innerHeight)) * 0.7 + 1, `sheet is ${sheet}px`);
    await page.click('#cancel');
    await settle(300);
    assert.equal(await shown('#form'), false);
  });

  test('tapping a building captures its real OSM id, not a typed one', async () => {
    await mode('place');
    const picked = await tapABuilding();
    assert.match(await page.$eval('#status', e => e.textContent), new RegExp(picked.name.slice(0, 12).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));

    await pick('category', 'blocks');
    await page.$eval('#levels', e => e.value = '4');
    await page.click('#save');
    await settle();

    const places = (await stored()).places;
    assert.equal(places.length, 1);
    assert.equal(places[0].anchor, picked.id);
    assert.equal(places[0].category, 'blocks');
    assert.equal(places[0].levels, 4);
  });

  test('tapping open ground in an anchored mode is refused', async () => {
    await mode('room');
    await tap(0.5, 0.1);
    await settle();
    assert.match(await page.$eval('#status', e => e.textContent), /no building/);
  });

  test('a path needs two points and saves as a LineString', async () => {
    await mode('path');
    assert.ok(await page.$eval('#finish', e => e.disabled));
    await tap(0.35, 0.45); await settle(300);
    assert.ok(await page.$eval('#finish', e => e.disabled), 'one point should not be a path');
    await tap(0.5, 0.5); await settle(300);
    assert.ok(!(await page.$eval('#finish', e => e.disabled)));

    await page.click('#finish');
    await page.select('#highway', 'footway');
    await page.select('#access', 'daytime');
    await page.click('#save');
    await settle();

    const paths = (await stored()).paths;
    assert.equal(paths.length, 1);
    assert.equal(paths[0].geometry.type, 'LineString');
    assert.equal(paths[0].geometry.coordinates.length, 2);
    assert.equal(paths[0].properties.highway, 'footway');
    assert.equal(paths[0].properties.access, 'daytime');
  });

  test('undo steps back through a path', async () => {
    await mode('path');
    await tap(0.3, 0.4); await settle(250);
    await tap(0.4, 0.4); await settle(250);
    await tap(0.5, 0.4); await settle(250);
    await page.click('#undo'); await settle(250);
    assert.match(await page.$eval('#status', e => e.textContent), /2 points/);
  });

  test('an area feature closes its ring', async () => {
    await mode('feature');
    await page.click('#geom-area'); await settle(250);
    await tap(0.3, 0.55); await settle(250);
    await tap(0.42, 0.55); await settle(250);
    await tap(0.42, 0.68); await settle(250);
    await page.click('#finish');
    await page.$eval('#amenity', e => e.value = 'bicycle_parking');
    await page.$eval('#capacity', e => e.value = '40');
    await page.click('#save');
    await settle();

    const features = (await stored()).features;
    const poly = features.find(f => f.geometry.type === 'Polygon');
    assert.ok(poly, 'no polygon saved');
    const ring = poly.geometry.coordinates[0];
    assert.deepEqual(ring[0], ring[ring.length - 1], 'ring not closed');
    assert.equal(poly.properties.capacity, 40);
  });

  test('a stall asks for its fest dates and saves them', async () => {
    await mode('feature');
    assert.equal(await shown('#stall-dates'), false, 'dates only for stalls');
    assert.ok((await page.$$eval('#amenities option', os => os.map(o => o.value))).includes('stall'));
    await page.click('#geom-area'); await settle(250);
    await tap(0.3, 0.3); await settle(250);
    await tap(0.4, 0.3); await settle(250);
    await tap(0.4, 0.4); await settle(250);
    await page.click('#finish');
    // The tag stays from the last feature saved, so start it afresh.
    await page.$eval('#amenity', e => { e.value = ''; e.dispatchEvent(new Event('input')); });
    await page.click('#amenity');
    await page.keyboard.type('stall');
    assert.equal(await shown('#stall-dates'), true);
    const today = await page.$eval('#stall-since', e => e.value);
    assert.match(today, /^\d{4}-\d{2}-\d{2}$/);
    assert.equal(await page.$eval('#stall-until', e => e.value), today);
    await page.$eval('#stall-until', e => { e.value = '2099-01-02'; e.dispatchEvent(new Event('input')); });
    await details();
    await page.$eval('#name', e => e.value = 'Robotics stall');
    await page.click('#save');
    await settle();
    const stall = (await stored()).features.find(f => f.properties.amenity === 'stall');
    assert.ok(stall, 'no stall saved');
    assert.equal(stall.properties.since, today);
    assert.equal(stall.properties.until, '2099-01-02');
    assert.equal(stall.properties.name, 'Robotics stall');
    assert.equal(await page.$eval('#stall-until', e => e.value), '2099-01-02', 'the next stall keeps the dates');
  });

  test('a room records building, floor and kind', async () => {
    await mode('room');
    const picked = await tapABuilding();
    await page.$eval('#floor', e => e.value = '2');
    await page.$eval('#room', e => e.value = '204');
    await details();
    await page.$eval('#name', e => e.value = 'Seminar Hall');
    await page.click('#save');
    await settle();

    const rooms = (await stored()).rooms;
    assert.equal(rooms.length, 1);
    assert.equal(rooms[0].anchor, picked.id);
    assert.equal(rooms[0].floor, 2);
    assert.equal(rooms[0].room, '204');
    assert.equal(rooms[0].name, 'Seminar Hall');
  });

  test('a place takes one tap for category', async () => {
    await mode('place');
    await tapABuilding();
    assert.equal(await shown('#short'), false);
    await pick('category', 'library');
    assert.equal(await page.$eval('#category [data-value="library"]', e => e.getAttribute('aria-checked')), 'true');
    await page.$eval('#levels', e => e.value = '4');
    await page.click('#save');
    await settle();
    const place = (await stored()).places.at(-1);
    assert.equal(place.category, 'library');
    assert.equal(place.levels, 4);
    assert.equal('short_name' in place, false);
  });

  test('room spot stays visible, extras are under more details', async () => {
    await mode('room');
    await tapABuilding();
    assert.ok(await shown('#spot'));
    assert.equal(await shown('#name'), false);
    await page.click('#more-details');
    assert.ok(await shown('#name'));
    assert.equal(await page.$eval('#more-details', e => e.getAttribute('aria-expanded')), 'true');
    await page.click('#cancel');
    await settle(300);
  });

  test('a personal cabin records its teacher', async () => {
    await mode('room');
    await tapABuilding();
    await pick('kind', 'classroom');
    assert.equal(await shown('#teacher'), false);
    await pick('kind', 'cabin');
    assert.ok(await shown('#teacher'));
    await page.$eval('#floor', e => e.value = '1');
    await page.$eval('#room', e => e.value = 'C-20');
    await page.$eval('#teacher', e => e.value = 'Prof. K. V. Rao');
    await page.click('#save');
    await settle();
    const cabin = (await stored()).rooms.at(-1);
    assert.equal(cabin.kind, 'cabin');
    assert.equal(cabin.room, 'C-20');
    assert.equal(cabin.teacher, 'Prof. K. V. Rao');

    await mode('room');
    await tapABuilding();
    await pick('kind', 'cabin');
    await page.$eval('#teacher', e => e.value = 'Leftover');
    await pick('kind', 'lab');
    await page.click('#save');
    await settle();
    assert.equal('teacher' in (await stored()).rooms.at(-1), false);
  });

  const fillCabin = (n, room, teacher) => page.evaluate((n, room, teacher) => {
    const row = document.querySelectorAll('#cabins .cabin-row')[n];
    for (const [cls, value] of [['.cabin-room', room], ['.cabin-teacher', teacher]]) {
      const input = row.querySelector(cls);
      input.value = value; input.dispatchEvent(new Event('input', { bubbles: true }));
    }
  }, n, room, teacher);

  test('choosing cluster prefills five cabins and floor 1', async () => {
    await mode('room');
    await tapABuilding();
    await page.$eval('#floor', e => e.value = '');
    await pick('kind', 'cluster');
    const walls = await page.$$eval('#cabins .cabin-row', rows =>
      rows.map(r => r.querySelector('[data-wall][aria-pressed="true"]').dataset.wall));
    assert.deepEqual(walls, ['left', 'left', 'front', 'right', 'right']);
    assert.equal(await page.$eval('#floor', e => e.value), '1');
    assert.equal(await shown('#room'), false);
    assert.equal(await shown('#teacher'), false);
    assert.ok(await shown('#cluster-name'));
  });

  test('a cluster needs a name and a cabin', async () => {
    await page.click('#save');
    await settle();
    assert.match(await page.$eval('#status', e => e.textContent), /name/i);
    await page.$eval('#cluster-name', e => e.value = 'Cluster B');
    const rows = await page.$$('#cabins .cabin-remove');
    for (const remove of rows) await remove.click();
    await page.click('#save');
    await settle();
    assert.match(await page.$eval('#status', e => e.textContent), /cabin/i);
    assert.equal((await stored()).rooms.filter(r => r.kind === 'cluster').length, 0);
    for (const wall of ['left', 'left', 'front', 'right', 'right']) {
      await page.click('#add-cabin');
      await page.click(`#cabins .cabin-row:last-child [data-wall="${wall}"]`);
    }
  });

  test('a cluster saves its cabins in one go', async () => {
    await fillCabin(0, 'C-11', 'Dr. A. Rao');
    await fillCabin(1, 'C-12', 'Dr. R. Kumar');
    await page.click('#add-cabin');
    await fillCabin(5, 'C-16', '');
    await page.click('#cabins .cabin-row:nth-child(6) [data-wall="back"]');
    assert.equal((await page.$$('#cluster-plan .fp-cabin')).length, 6);
    await page.click('#save');
    await settle();
    const cluster = (await stored()).rooms.find(r => r.kind === 'cluster');
    assert.equal(cluster.name, 'Cluster B');
    assert.equal(cluster.floor, 1);
    assert.deepEqual(cluster.cabins, [
      { room: 'C-11', teacher: 'Dr. A. Rao', wall: 'left' }, { room: 'C-12', teacher: 'Dr. R. Kumar', wall: 'left' },
      { wall: 'front' }, { wall: 'right' }, { wall: 'right' }, { room: 'C-16', wall: 'back' }]);
    assert.equal('teacher' in cluster || 'room' in cluster, false);
  });

  test("cabin numbers can't clash on a floor", async () => {
    const { rooms } = await stored();
    const before = rooms.length;
    await mode('room');
    await tapABuilding(rooms.find(r => r.kind === 'cluster').anchor);
    await pick('kind', 'cabin');
    await page.$eval('#floor', e => e.value = '1');
    await page.$eval('#room', e => e.value = 'C-12');
    await page.click('#save');
    await settle();
    const status = await page.$eval('#status', e => e.textContent);
    assert.ok(status.includes('C-12') && status.includes('Cluster B'), status);
    assert.equal((await stored()).rooms.length, before);
    await page.click('#cancel');
    await settle(300);
  });

  test('works records default to today and carry an id', async () => {
    await mode('construction');
    await tapABuilding();
    await page.click('#save');
    await settle();

    const works = (await stored()).construction;
    assert.equal(works.length, 1);
    assert.match(works[0].id, /^con-[0-9a-z]+$/);
    assert.match(works[0].since, /^\d{4}-\d{2}-\d{2}$/);
  });

  test('each file exports in the shape its schema expects', async () => {
    await openTools();
    for (const [file, shape] of [['places', 'array'], ['rooms', 'array'], ['construction', 'array'],
                                 ['paths', 'fc'], ['features', 'fc']]) {
      await page.select('#export-file', file);
      await page.click('#export');
      await settle(300);
      const parsed = JSON.parse(await page.$eval('#json', e => e.value));
      if (shape === 'array') assert.ok(Array.isArray(parsed), `${file} should be an array`);
      else {
        assert.equal(parsed.type, 'FeatureCollection', `${file} should be a FeatureCollection`);
        assert.ok(Array.isArray(parsed.features));
      }
    }
  });

  test('everything survives a reload', async () => {
    const before = await stored();
    await load();
    assert.deepEqual(await stored(), before);
  });

  test('old drafts still edit cleanly', async () => {
    const id = await page.evaluate(() => map.querySourceFeatures('buildings').find(f => f.properties.building)?.properties['@id']);
    const seed = { anchor: id, floor: 0, kind: 'cabin' };
    await page.evaluate(row => localStorage.setItem('nitw-survey', JSON.stringify({ rooms: [row] })), seed);
    await load();
    await openTools();
    await page.click('#saved-drafts button');
    await settle();
    await page.click('#save');
    await settle();
    assert.deepEqual((await stored()).rooms, [seed]);
  });
});
