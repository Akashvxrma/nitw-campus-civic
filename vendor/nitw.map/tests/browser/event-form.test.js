import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import puppeteer from 'puppeteer-core';
import { PORT, SITE } from './open-map.js';

const API = 'https://map-api.sdcnitw.in';
const TURNSTILE = 'https://challenges.cloudflare.com/turnstile/v0/api.js';
const STUB = `window.__resets = 0;
window.turnstile = {
  render(el, o) { window.__ts = o; setTimeout(() => o.callback('XXXX.DUMMY.TOKEN.XXXX')); return 'w1'; },
  reset() { window.__resets++; setTimeout(() => window.__ts.callback('XXXX.DUMMY.TOKEN.XXXX')); },
  getResponse() { return 'XXXX.DUMMY.TOKEN.XXXX'; }, remove() {}
};`;
const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET, POST, PATCH, DELETE',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization' };
const XSS = '<img src=x onerror="window.__xss=1">';
const D = 24 * 3600e3;
// A campus date a few days out, as IST sees it.
const campusDay = days => new Date(Date.now() + days * D + 5.5 * 3600e3).toISOString().slice(0, 10);
const DAY = campusDay(3);

const square = ([x, y]) => ({ type: 'Polygon', coordinates: [[[x, y], [x + 1e-4, y], [x + 1e-4, y + 1e-4], [x, y]]] });
const FEATURES = { type: 'FeatureCollection', features: [
  { type: 'Feature', geometry: square([79.5296, 17.9839]), properties: { id: 'stall-robo', amenity: 'stall',
    name: 'Robotics stall', since: campusDay(0), until: campusDay(1) } },
  { type: 'Feature', geometry: square([79.5292, 17.9839]), properties: { id: 'stall-gone', amenity: 'stall',
    name: 'Robotics old stall', since: campusDay(-5), until: campusDay(-4) } }] };

let server, browser, page, calls = [], replies = [];
const errors = [];
const json = (status, body) => ({ status, body: JSON.stringify(body), contentType: 'application/json' });

before(async () => {
  server = spawn('python3', ['-m', 'http.server', PORT], { stdio: 'ignore' });
  await new Promise(r => setTimeout(r, 800));
  browser = await puppeteer.launch({ executablePath: process.env.CHROMIUM_PATH ?? '/usr/bin/chromium-browser',
    headless: 'new', args: ['--no-sandbox'] });
  page = await browser.newPage();
  page.on('pageerror', e => errors.push(e.message));
  await page.setRequestInterception(true);
  page.on('request', r => {
    const url = r.url();
    if (url.startsWith(TURNSTILE)) return r.respond({ contentType: 'text/javascript', body: STUB });
    if (url.endsWith('/data/curated/features.json')) return r.respond(json(200, FEATURES));
    if (url.startsWith(API)) {
      if (r.method() === 'OPTIONS') return r.respond({ status: 204, headers: CORS, body: '' });
      calls.push({ method: r.method(), url, headers: r.headers(), body: r.postData() ? JSON.parse(r.postData()) : null });
      const next = replies.shift() ?? json(500, { errors: ['no reply queued'] });
      if (next === 'abort') return r.abort('failed');
      return r.respond({ ...next, headers: { ...CORS, ...next.headers } });
    }
    return r.continue();
  });
  await page.emulateTimezone('America/Los_Angeles');
  await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
});
after(async () => { await browser?.close(); server?.kill(); });

const reset = () => { calls = []; replies = []; };
const set = (sel, value) => page.$eval(sel, (e, v) => {
  e.value = v; e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true }));
}, value);
const text = sel => page.$eval(sel, e => e.textContent.trim());

async function openForm() {
  await page.goto(`${SITE}/events/new/`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('#ev-form');
}

async function fill({ title = 'DJ Night' } = {}) {
  await set('#ev-email', 'club@student.nitw.ac.in');
  await set('#ev-organizer', 'Music Club');
  await set('#ev-title', title);
  await page.click('label:has(input[name="category"][value="music"])');
  await set('#ev-building', 'library');
  await page.waitForSelector('#ev-building-list [role="option"]');
  await page.click('#ev-building-list [role="option"]');
  await set('#ev-date', DAY);
  await set('#ev-start', '18:00');
  await set('#ev-end-date', DAY);
  await set('#ev-end', '21:00');
  await page.click('label:has(input[name="show"][value="1d"])');
}

const submit = async () => {
  await page.waitForFunction(() => window.__ts);
  await page.click('#ev-submit');
};

test('a club sends an event and gets its private edit link', async () => {
  reset();
  replies.push(json(201, { id: 'sub1', token: 'tok_123-abc' }));
  await openForm();
  await fill();
  await submit();
  await page.waitForSelector('#ev-done:not([hidden])');
  const [call] = calls;
  assert.equal(call.method, 'POST');
  assert.equal(call.url, `${API}/v1/events`);
  assert.deepEqual(call.body, {
    email: 'club@student.nitw.ac.in', organizer: 'Music Club', title: 'DJ Night', category: 'music',
    anchor: 'relation/3546876', startsAt: `${DAY}T18:00:00+05:30`, endsAt: `${DAY}T21:00:00+05:30`,
    showFrom: call.body.showFrom, turnstile: 'XXXX.DUMMY.TOKEN.XXXX' });
  assert.equal(Date.parse(call.body.startsAt) - Date.parse(call.body.showFrom), D);
  assert.equal(await page.$eval('#ev-link', e => e.value), `${SITE}/events/edit/#t=tok_123-abc`);
  assert.match(await text('#ev-done'), /Sent for review/);
  assert.match(await text('#ev-done'), /only way to change or cancel/);
  assert.ok(await page.$('#ev-copy'));
  assert.equal(await page.$eval('#ev-form', e => e.hidden), true);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  assert.deepEqual(errors, []);
});

test('a club can hold its event at a fest stall while the stall is up', async () => {
  reset();
  replies.push(json(201, { id: 'sub2', token: 'tok_stall' }));
  await openForm();
  await fill();
  await set('#ev-building', 'robotics');
  await page.waitForSelector('#ev-building-list [role="option"]');
  const options = await page.$$eval('#ev-building-list [role="option"]', os => os.map(o => o.textContent));
  assert.equal(options.length, 1, options.join());
  assert.match(options[0], /^Robotics stallStall · near /);
  await page.click('#ev-building-list [role="option"]');
  assert.match(await text('#ev-building-chosen'), /^Stall/);
  await submit();
  await page.waitForSelector('#ev-done:not([hidden])');
  assert.equal(calls[0].body.anchor, 'stall-robo');
});

test('the form catches mistakes before sending anything', async () => {
  reset();
  await openForm();
  await submit();
  await page.waitForSelector('#ev-summary:not([hidden])');
  assert.equal(calls.length, 0);
  assert.match(await text('.field-error[data-for="title"]'), /Title is required/);
  assert.match(await text('.field-error[data-for="anchor"]'), /building/);
  assert.equal(await page.$eval('#ev-title', e => e.getAttribute('aria-invalid')), 'true');
  // fixing a field clears its own complaint straight away
  await set('#ev-title', 'Quiz');
  await page.click('label:has(input[name="category"][value="talk"])');
  assert.equal(await page.$eval('.field-error[data-for="title"]', e => e.hidden), true);
  assert.equal(await page.$eval('.field-error[data-for="category"]', e => e.hidden), true);
  assert.equal(await page.$eval('#ev-title', e => e.hasAttribute('aria-invalid')), false);
  assert.equal(await page.$eval('.field-error[data-for="anchor"]', e => e.hidden), false);
  assert.equal(await page.$eval('#ev-summary', e => e.hidden), true);
  // picking the start day fills in the end day, and its complaint goes too
  await set('#ev-date', DAY);
  assert.equal(await page.$eval('#ev-end-date', e => e.value), DAY);
  assert.equal(await page.$eval('.field-error[data-for="endDate"]', e => e.hidden), true);
});

test("the server's own objections show next to the form", async () => {
  reset();
  replies.push(json(422, { errors: ['title must be at most 80 characters', 'the event has already ended'] }));
  await openForm();
  await fill();
  await submit();
  await page.waitForFunction(() => document.querySelector('#ev-summary')?.textContent.includes('80'));
  assert.match(await text('#ev-summary'), /Title must be at most 80 characters\./);
  assert.match(await text('.field-error[data-for="title"]'), /80 characters/);
  assert.match(await text('.field-error[data-for="end"]'), /already ended/);
  assert.equal(await page.$eval('#ev-done', e => e.hidden), true);
  // a used spam-check token is replaced before the next try
  await page.waitForFunction(() => window.__resets === 1);
});

test('a cold start (503) is retried once and goes through', async () => {
  reset();
  replies.push({ status: 503, body: 'error code: 1102', contentType: 'text/plain' }, json(201, { id: 's', token: 't1' }));
  await openForm();
  await fill();
  await submit();
  await page.waitForSelector('#ev-done:not([hidden])');
  assert.equal(calls.length, 2);
  assert.deepEqual(calls[0].body, calls[1].body);
});

test('a failed connection is retried once, then explained', async () => {
  reset();
  replies.push('abort', 'abort');
  await openForm();
  await fill();
  await submit();
  await page.waitForFunction(() => /connection/.test(document.querySelector('#ev-summary')?.textContent));
  assert.equal(calls.length, 2);
  for (const [status, pattern] of [[403, /spam check/], [429, /tomorrow/], [413, /too large/]]) {
    replies.push(json(status, { errors: ['too many submissions from this network today, try again tomorrow'] }));
    await page.waitForFunction(() => window.__ts && !document.querySelector('#ev-submit').disabled);
    await page.click('#ev-submit');
    await page.waitForFunction(p => new RegExp(p).test(document.querySelector('#ev-summary').textContent),
      {}, pattern.source);
  }
});

test('a title full of markup stays plain text', async () => {
  reset();
  replies.push(json(201, { id: 's', token: 't2' }));
  await openForm();
  await fill({ title: XSS });
  await submit();
  await page.waitForSelector('#ev-done:not([hidden])');
  assert.equal(calls[0].body.title, XSS);
  assert.equal(await text('#ev-done-title'), XSS);
  assert.equal(await page.evaluate(() => window.__xss), undefined);
});

test('a poster is shrunk, re-encoded and previewed', async () => {
  reset();
  replies.push(json(201, { id: 's', token: 't3' }));
  await openForm();
  await fill();
  await page.$eval('#ev-poster', async input => {
    const canvas = Object.assign(document.createElement('canvas'), { width: 3000, height: 2000 });
    const g = canvas.getContext('2d');
    g.fillStyle = '#c33'; g.fillRect(0, 0, 3000, 2000);
    const blob = await new Promise(r => canvas.toBlob(r, 'image/png'));
    const dt = new DataTransfer();
    dt.items.add(new File([blob], 'poster.png', { type: 'image/png' }));
    input.files = dt.files;
    input.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await page.waitForSelector('#ev-poster-preview img');
  await submit();
  await page.waitForSelector('#ev-done:not([hidden])');
  const poster = calls[0].body.poster;
  assert.ok(poster.startsWith('UklGR') || poster.startsWith('/9j/'), poster.slice(0, 10));
  const size = await page.evaluate(async b64 => {
    const bytes = Uint8Array.from(atob(b64), c => c.charCodeAt(0));
    const img = await createImageBitmap(new Blob([bytes]));
    return [img.width, img.height];
  }, poster);
  assert.deepEqual(size, [1100, 733]);
});

const EVENT = {
  title: XSS, organizer: 'Music Club', category: 'music', anchor: 'relation/3546876', room: 'Hall 2',
  startsAt: `${DAY}T12:30:00+00:00`, endsAt: `${DAY}T15:30:00+00:00`, showFrom: `${campusDay(0)}T12:30:00+00:00`,
  description: 'Bring your ID'
};

test('the edit page opens by its private link, saves changes and cancels', async () => {
  reset();
  replies.push(json(200, { status: 'approved', event: EVENT, live: { ...EVENT, id: 'e1', status: 'scheduled' } }));
  await page.goto(`${SITE}/events/edit/#t=tok_123-abc`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('#ev-form:not([hidden])');
  assert.equal(calls[0].method, 'GET');
  assert.equal(calls[0].url, `${API}/v1/events/manage`);
  assert.equal(calls[0].headers.authorization, 'Bearer tok_123-abc');
  assert.equal(await text('#ev-status-title'), 'On the map');
  assert.equal(await page.$eval('#ev-title', e => e.value), XSS);
  assert.equal(await page.$eval('#ev-start', e => e.value), '18:00');
  assert.equal(await page.$eval('#ev-end', e => e.value), '21:00');
  assert.equal(await page.$eval('#ev-building', e => e.value), 'Central Library, NITW');
  assert.equal(await page.$eval('input[name="show"]:checked', e => e.value), '3d');
  assert.equal(await page.$('#ev-email'), null);
  assert.equal(await page.evaluate(() => window.__xss), undefined);

  replies.push(json(201, { id: 'sub2' }));
  await set('#ev-title', 'DJ Night, now longer');
  await page.click('#ev-submit');
  await page.waitForFunction(() => document.querySelector('#ev-status-title').textContent === 'Waiting for review');
  const patch = calls[1];
  assert.equal(patch.method, 'PATCH');
  assert.equal(patch.headers.authorization, 'Bearer tok_123-abc');
  assert.equal(patch.body.title, 'DJ Night, now longer');
  assert.equal(patch.body.startsAt, `${DAY}T18:00:00+05:30`);
  assert.equal(patch.body.room, 'Hall 2');
  assert.equal(patch.body.description, 'Bring your ID');
  assert.ok(patch.body.showFrom);
  assert.equal('email' in patch.body || 'turnstile' in patch.body, false);
  assert.match(await text('#ev-status-detail'), /stays on the map/);

  replies.push(json(200, { status: 'cancelled' }));
  await page.click('#ev-cancel');
  await page.waitForSelector('#ev-cancel-yes');
  await page.click('#ev-cancel-yes');
  await page.waitForFunction(() => document.querySelector('#ev-status-title').textContent === 'Cancelled');
  assert.equal(calls[2].method, 'DELETE');
  assert.equal(calls[2].headers.authorization, 'Bearer tok_123-abc');
  assert.equal(await page.$eval('#ev-form', e => e.hidden), true);
  assert.ok(calls.every(c => !c.url.includes('tok_123')));
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
});

test('editing a waiting event keeps its poster without asking for it again', async () => {
  reset();
  replies.push(json(200, { status: 'pending', event: EVENT, live: null }));
  await page.goto(`${SITE}/events/new/`, { waitUntil: 'domcontentloaded' });
  await page.goto(`${SITE}/events/edit/#t=tok_9`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('#ev-form:not([hidden])');
  assert.equal(await text('#ev-status-title'), 'Waiting for review');
  assert.equal(await page.$('#ev-poster-again'), null);
});

test('an edit page without a working link says what to do', async () => {
  reset();
  await page.goto(`${SITE}/events/edit/`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('#ev-message:not([hidden])');
  assert.match(await text('#ev-message'), /private edit link/);
  assert.equal(calls.length, 0);

  replies.push(json(404, { errors: ['this edit link is not valid'] }));
  await page.goto(`${SITE}/events/edit/#t=nope`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => /not valid/.test(document.querySelector('#ev-message')?.textContent));
  assert.equal(await page.$eval('#ev-form', e => e.hidden), true);
});
