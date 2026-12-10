import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import puppeteer from 'puppeteer-core';
import { openMap, PORT } from './open-map.js';

// Approved events come from the review service; posters only from its posters folder.
const POSTER = 'https://map-api.sdcnitw.in/files/posters/01TEST-aaaaaaaa.svg';
const SVG = '<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8"></svg>';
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
  // Notes any event marker that turns up while the opening rise still hides the map.
  await page.evaluateOnNewDocument(() => {
    window.__eventsBeforeRise = 0;
    new MutationObserver(records => {
      const canvas = document.querySelector('.maplibregl-canvas');
      const hidden = canvas && Number(getComputedStyle(canvas).opacity) < 1;
      for (const r of records) for (const n of r.addedNodes)
        if (hidden && n.classList?.contains('event-marker')) window.__eventsBeforeRise++;
    }).observe(document, { childList: true, subtree: true });
  });
  await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
  await page.setRequestInterception(true);
  page.on('request', request => {
    if (request.url() === POSTER) return request.respond({ status: 200, contentType: 'image/svg+xml', body: SVG });
    if (!request.url().startsWith('https://map-api.sdcnitw.in/files/events.json')) return request.continue();
    const now = Date.now();
    request.respond({ status: 200, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: JSON.stringify([{
      id: 'browser-live', title: 'Verified browser performance', category: 'music',
      anchor: 'way/297170787', room: 'Seminar Hall (E&TC)', status: 'scheduled',
      startsAt: new Date(now - 3600000).toISOString(),
      endsAt: new Date(now + 3600000).toISOString(), organizer: 'Test organizer'
    }, {
      id: 'browser-poster', title: 'Poster event', category: 'culture',
      anchor: 'way/297170785', status: 'scheduled',
      poster: POSTER,
      startsAt: new Date(now - 3600000).toISOString(),
      endsAt: new Date(now + 3600000).toISOString(), organizer: 'Test organizer'
    }, {
      id: 'browser-second', title: 'Second talk', category: 'talk',
      anchor: 'way/297170785', status: 'scheduled',
      startsAt: new Date(now - 1800000).toISOString(),
      endsAt: new Date(now + 1800000).toISOString(), organizer: 'Second club'
    }]) });
  });
  await openMap(page);
  // Events arrive from the review service after the map is up.
  await page.waitForSelector('.event-marker');
  // As on first load before, let the posters finish rising before tapping anything.
  await new Promise(resolve => setTimeout(resolve, 1500));
});

after(async () => { await browser?.close(); server?.kill(); });

test('events arrive after the opening rise, on a map that can be seen', async () => {
  assert.equal(await page.evaluate(() => window.__eventsBeforeRise), 0);
  assert.equal(await page.$eval('.maplibregl-canvas', c => getComputedStyle(c).opacity), '1');
});

const markers = () => page.$$('.maplibregl-marker.event-marker');
// Hiding the posters lives in the events list now.
const togglePosters = async () => {
  await page.evaluate(() => window.ui.closeSheets());
  await page.$eval('#tab-campus', b => b.click());
  await page.click('#events-posters');
  await page.$eval('#tab-map', b => b.click());
  await page.waitForFunction(() => document.getElementById('campus').hidden);
};

test('a live event marker opens its information panel and can be hidden', async () => {
  // Close enough, the posters of neighbouring buildings no longer overlap and stand apart.
  await page.evaluate(() => {
    const ring = window.data.buildings.features.find(f => f.properties['@id'] === 'way/297170787').geometry.coordinates.flat(2);
    window.map.jumpTo({ zoom: 18, center: [ring[0], ring[1]] });
  });
  await page.waitForFunction(() => document.querySelectorAll('.maplibregl-marker.event-marker').length === 2, { timeout: 8000 });
  assert.equal((await markers()).length, 2, 'one single marker and one stack');
  assert.equal(await page.evaluate(() => window.eventLayer.visible()), true);
  assert.equal(await page.evaluate(() => window.map.getLayoutProperty('building-labels', 'visibility')), 'none');
  await page.click('.event-disco-button');
  assert.equal(await page.$eval('#event-title', e => e.textContent), 'Verified browser performance');
  assert.match(await page.$eval('#event-status', e => e.textContent), /^LIVE/);
  assert.match(await page.$eval('#event-club', e => e.textContent), /Music/);
  assert.equal((await page.$$('.maplibregl-popup')).length, 0, 'an event click does not open a place popup');
  const spot = () => page.evaluate(() => window.map.getSource('rooms').serialize().data.features?.length ?? 0);
  assert.ok(await spot() > 0, 'the event room is marked on the map');
  await page.keyboard.press('Escape');
  assert.equal(await spot(), 0, 'closing the event clears the room mark');
  await togglePosters();
  assert.equal((await markers()).length, 0);
  assert.equal(await page.evaluate(() => window.eventLayer.visible()), false);
});

test('a poster event renders its supplied image as a compact event card', async () => {
  await togglePosters();
  assert.equal((await page.$$('.event-poster')).length, 1);
  assert.equal(await page.$eval('.event-poster img', image => image.getAttribute('src')), POSTER);
  assert.equal(await page.$eval('.event-marker.event-poster', e => getComputedStyle(e).pointerEvents), 'none');
  assert.equal(await page.$eval('.event-poster-button', e => getComputedStyle(e).pointerEvents), 'auto');
  assert.equal(await page.$eval('.event-poster-button', e => getComputedStyle(e).animationDuration), '7s');
  const posterScale = Number(await page.$eval('.event-poster-button', e => e.style.getPropertyValue('--event-object-scale')));
  await page.evaluate(() => window.map.zoomTo(window.map.getZoom() + 2, { duration: 0 }));
  await page.waitForFunction(before => Number(document.querySelector('.event-poster-button').style.getPropertyValue('--event-object-scale')) > before, {}, posterScale);
  const closeLift = Math.abs(Number.parseFloat(await page.$eval('.event-poster-button', e => e.style.getPropertyValue('--poster-lift'))));
  await page.evaluate(() => window.map.zoomTo(window.map.getZoom() - 4, { duration: 0 }));
  await page.waitForFunction(before => Math.abs(Number.parseFloat(document.querySelector('.event-poster-button').style.getPropertyValue('--poster-lift'))) < before, {}, closeLift);
  await page.evaluate(() => window.map.zoomTo(window.map.getZoom() + 2, { duration: 0 }));
  await togglePosters();
});

test('a live music event announces itself briefly, without rendering a map pin', async () => {
  await togglePosters();
  assert.equal((await page.$$('.event-disco-object')).length, 1);
  assert.equal((await page.$$('.event-disco-object img')).length, 1, 'music announcement uses a 3D disco ball object');
  assert.equal((await page.$$('.event-music .event-marker-core')).length, 0, 'music announcement is not a map pin');
  assert.equal(await page.$eval('.event-marker.event-music', e => getComputedStyle(e).pointerEvents), 'none');
  assert.equal(await page.$eval('.event-disco-button', e => getComputedStyle(e).pointerEvents), 'auto');
  assert.notEqual(await page.$eval('.event-disco-object', e => getComputedStyle(e).animationName), 'none');
  assert.equal(await page.$eval('.event-disco-object', e => getComputedStyle(e).animationDuration), '7.5s');
  await page.waitForFunction(() => window.map.queryRenderedFeatures({ layers: ['live-event-venue-fill'] }).length >= 1);
  const scaleBefore = Number(await page.$eval('.event-disco-object', e => e.style.getPropertyValue('--event-object-scale')));
  await page.evaluate(() => window.map.zoomTo(window.map.getZoom() + 2, { duration: 0 }));
  await page.waitForFunction(before => Number(document.querySelector('.event-disco-object').style.getPropertyValue('--event-object-scale')) > before, {}, scaleBefore);
  await page.$eval('.event-disco-button', button => button.click());
  assert.equal(await page.$eval('.event-marker', e => e.classList.contains('event-selected')), true);
  await new Promise(resolve => setTimeout(resolve, 7800));
  assert.equal(await page.$eval('.event-disco-object', e => getComputedStyle(e).opacity), '1');
  assert.ok(await page.evaluate(() => window.map.queryRenderedFeatures({ layers: ['live-event-venue-fill'] }).length) >= 1,
    'the host-building highlight remains while the event is selected');
  assert.equal((await markers()).length, 2, 'event objects remain available for their next introduction');
  await togglePosters();
});

test('every event marker stands on its own building, whatever is drawn before it', async () => {
  await page.evaluate(() => window.ui.closeSheets());
  if (!(await page.$('.event-marker'))) await togglePosters();
  await page.waitForSelector('.event-marker');
  const off = await page.evaluate(() => [...document.querySelectorAll('.maplibregl-marker.event-marker')].map(el => {
    const r = el.getBoundingClientRect(), c = map.getCanvas().getBoundingClientRect();
    const m = el.style.transform.match(/translate\(([-\d.]+)px, ([-\d.]+)px\)/);
    return Math.round(Math.hypot(r.x + r.width / 2 - c.x - Number(m[1]), r.bottom - c.y - Number(m[2])));
  }));
  assert.equal(off.length, 2);
  assert.deepEqual(off, [0, 0], 'marker feet sit on their map points');
});

test('a room panel lists the matching live event and its floor', async () => {
  await togglePosters();
  await page.click('#dock-search');
  await page.$eval('#search-input', input => {
    input.value = 'Seminar Hall E&TC'; input.dispatchEvent(new Event('input'));
  });
  await page.click('#search-results .search-result');
  assert.match(await page.$eval('#detail-meta', e => e.textContent), /First floor/i);
  assert.match(await page.$eval('#detail-body', e => e.textContent), /Verified browser performance/);
  assert.match(await page.$eval('.room-facts', e => e.textContent), /Room type.*Seminar hall.*Building.*First floor/i);
});

test('events at the same building stack and fan out', async () => {
  await page.evaluate(() => window.ui.closeSheets());
  if (!(await page.$('.event-marker'))) await togglePosters();
  assert.equal((await page.$$('.event-stack')).length, 1);
  assert.equal(await page.$eval('.event-stack-count', e => e.textContent), '2');
  const top = await page.$$eval('.event-stack .event-stack-layer', els => els.map(e => e.dataset.id));
  assert.deepEqual(top, ['browser-second', 'browser-poster'], 'earliest ending on top');
  const tie = await page.$eval('.event-stack .event-stack-layer', e => {
    e.classList.add('event-at-stall');
    const seen = [getComputedStyle(e, '::after').content, getComputedStyle(e, '::before').content];
    e.classList.remove('event-at-stall');
    return seen;
  });
  assert.deepEqual(tie, ['none', 'none'], 'a stacked card has no line down to its stall');
  await page.$eval('.event-stack .event-stack-layer button', b => b.click());
  assert.equal(await page.$eval('.event-stack', e => e.classList.contains('fanned')), true);
  assert.equal(await page.$eval('#event-sheet', e => e.hidden), true, 'the first tap only fans the stack');
  await page.$eval('.event-stack .event-stack-layer:nth-child(2) button', b => b.click());
  assert.equal(await page.$eval('#event-title', e => e.textContent), 'Poster event');
  await page.keyboard.press('Escape');
  assert.equal(await page.$eval('.event-stack', e => e.classList.contains('fanned')), false);
});

test('a limit keeps only the first cards, posters first, and showing again brings all back', async () => {
  const count = () => page.$$eval('.maplibregl-marker.event-marker', els => els.length);
  await page.evaluate(() => window.eventLayer.setVisible(true, { limit: 1 }));
  assert.equal(await count(), 1);
  assert.ok(await page.$('.event-stack .event-poster'), 'the card with a poster is the one kept');
  await page.evaluate(() => window.eventLayer.setVisible(true));
  assert.equal(await count(), 2);
});

test('on a tilted map an event in a mapped room stands at its floor, others on the ground', async () => {
  // How far the room event's marker sits above the room's ground point, in screen pixels.
  const lift = () => page.evaluate(() => {
    const at = window.data.rooms.find(r => r.name === 'Seminar Hall (E&TC)').at;
    const e = document.querySelector('.maplibregl-marker.event-marker[data-ids="browser-live"]');
    const y = Number(e.style.transform.match(/translate\(([-\d.]+)px, ([-\d.]+)px\)/)[2]);
    return Math.round(y - window.map.project(at).y);
  });
  const height = id => page.$eval(`.maplibregl-marker.event-marker[data-ids~="${id}"]`, e => Number(e.dataset.height));
  assert.ok(await height('browser-live') > 0, 'the room event knows its floor');
  assert.equal(await height('browser-poster'), 0, 'an event without a room stays on the ground');
  await page.evaluate(() => window.map.jumpTo({ pitch: 60 }));
  assert.ok(await lift() < -5, 'tilted, the room event is raised');
  await page.evaluate(() => window.map.jumpTo({ pitch: 0 }));
  assert.ok(Math.abs(await lift()) < 1, 'flat, there is nothing to raise');
});

test('posters stay up after their arrival', async () => {
  await page.evaluate(() => window.eventLayer.setVisible(true));
  await new Promise(resolve => setTimeout(resolve, 7600));
  assert.equal(await page.$eval('.event-poster-button', e => getComputedStyle(e).opacity), '1');
});

test('focus lifts one marker above the rest', async () => {
  await page.evaluate(() => window.eventLayer.focus('browser-live'));
  const z = await page.$$eval('.maplibregl-marker.event-marker', els => els.map(e => [e.classList.contains('event-focus'), Number(e.style.zIndex || 0)]));
  const focused = z.find(([f]) => f), others = z.filter(([f]) => !f);
  assert.ok(focused, 'one marker is focused');
  assert.ok(others.every(([, n]) => n < focused[1]));
  await page.evaluate(() => window.eventLayer.focus(null));
  assert.equal((await page.$$('.event-focus')).length, 0);
});

test('a poster rebuilt by zooming is the same size and height as the rest', async () => {
  await page.evaluate(() => window.map.zoomTo(window.map.getZoom() - 3, { duration: 0 }));
  await page.waitForFunction(() => !window.map.isMoving());
  await page.evaluate(() => window.map.zoomTo(window.map.getZoom() + 3, { duration: 0 }));
  await page.waitForFunction(() => !window.map.isMoving());
  const looks = await page.$$eval('.maplibregl-marker.event-poster .event-poster-button, .maplibregl-marker.event-stack-marker .event-poster-button',
    els => els.map(e => getComputedStyle(e).transform));
  assert.ok(looks.length > 0);
  assert.ok(looks.every(t => t !== 'none'), 'every poster keeps its lift and scale');
});

test('turning or tilting the map never regroups the posters', async () => {
  const stacks = () => page.$$eval('.maplibregl-marker.event-marker', els => els.map(e => e.dataset.ids).sort().join('|'));
  const before = await stacks();
  for (const [bearing, pitch] of [[40, 30], [120, 55], [-60, 10], [0, 0]]) {
    await page.evaluate(([b, p]) => window.map.jumpTo({ bearing: b, pitch: p }), [bearing, pitch]);
    await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
    assert.equal(await stacks(), before, `same stacks at bearing ${bearing}, pitch ${pitch}`);
  }
});
