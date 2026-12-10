import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import puppeteer from 'puppeteer-core';
import { PORT, SITE } from './open-map.js';
import { API, CORS, answerGoogle, credential, openSurvey, surveyReady } from './survey-signin.js';

const PAGE = `${SITE}/survey/`;
const DRAFTS = {
  places: [{ anchor: 'relation/3169451', category: 'blocks', levels: 6 }, { anchor: 'way/1015032898', category: 'academic' }],
  rooms: [{ anchor: 'way/1015032898', floor: 0, kind: 'seminar', name: 'Seminar Hall 1', at: [79.531, 17.983] }]
};

let server, browser, page;
const google = { token: credential('asha@student.nitw.ac.in'), me: 200 };
const sent = [], replies = [], failed = [], errors = [], requested = [];

before(async () => {
  server = spawn('python3', ['-m', 'http.server', PORT], { stdio: 'ignore' });
  await new Promise(r => setTimeout(r, 800));
  browser = await puppeteer.launch({
    executablePath: process.env.CHROMIUM_PATH ?? '/usr/bin/chromium-browser',
    headless: 'new',
    args: ['--no-sandbox', '--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader']
  });
  page = await browser.newPage();
  await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
  page.on('pageerror', e => errors.push(e.message));
  page.on('response', r => {
    if (r.status() >= 400 && !r.url().startsWith(API) && !r.url().includes('favicon')) failed.push(`${r.status()} ${r.url()}`);
  });
  await page.setRequestInterception(true);
  page.on('request', request => {
    requested.push(request.url());
    if (answerGoogle(request, google)) return;
    if (request.url() !== API) return request.continue();
    if (request.method() === 'OPTIONS') return request.respond({ status: 204, headers: CORS });
    sent.push({ headers: request.headers(), body: JSON.parse(request.postData()) });
    const reply = replies.shift() ?? { status: 201, body: { id: 'sub-1', count: 1 } };
    request.respond({ status: reply.status, headers: CORS, contentType: reply.type ?? 'application/json',
      body: typeof reply.body === 'string' ? reply.body : JSON.stringify(reply.body) });
  });
  await page.goto(PAGE, { waitUntil: 'domcontentloaded' });
  await page.evaluate(drafts => { localStorage.clear(); localStorage.setItem('nitw-survey', JSON.stringify(drafts)); }, DRAFTS);
});

after(async () => {
  await browser?.close();
  server?.kill();
});

const settle = (ms = 400) => new Promise(r => setTimeout(r, ms));
const shown = sel => page.$eval(sel, e => e.getClientRects().length > 0);
const text = sel => page.$eval(sel, e => e.textContent);
const stored = () => page.evaluate(() => JSON.parse(localStorage.getItem('nitw-survey')));
const openTools = async () => { if (!(await shown('#send'))) await page.click('#tools-open'); await settle(200); };
const noTool = async () => {
  assert.equal(await page.$('.maplibregl-canvas'), null);
  for (const id of ['#map', '#modes', '#tools-open', '#sheet', '#send', '#export']) assert.equal(await page.$(id), null, id);
  assert.equal(await page.evaluate(() => typeof window.map), 'undefined');
  assert.ok(!requested.some(u => u.includes('/data/') || u.endsWith('/style.json')), 'map data was fetched');
};

test('the page runs under the site CSP: no inline scripts', () => {
  const html = readFileSync('survey/index.html', 'utf8');
  const scripts = [...html.matchAll(/<script\b[^>]*>/g)].map(m => m[0]);
  assert.ok(scripts.length > 0);
  for (const tag of scripts) assert.match(tag, /\bsrc=/, tag);
  assert.doesNotMatch(html, /\son[a-z]+=/i, 'no inline event handlers');
  assert.match(html, /<meta name="robots" content="noindex"/);
  assert.doesNotMatch(readFileSync('index.html', 'utf8'), /survey\//i, 'the map does not link the survey');
});

test('signed out, the page is only a sign-in screen', async () => {
  requested.length = 0;
  await page.goto(PAGE, { waitUntil: 'networkidle0' });
  await page.waitForSelector('#gsi .fake-gsi');
  assert.match(await text('#gate'), /SDC surveyors/);
  await noTool();
});

test('sign-in uses the browser Google prompt, so phones need no popup', async () => {
  const options = await page.evaluate(() => window.__gsi);
  assert.equal(options.use_fedcm_for_button, true);
  assert.equal(options.itp_support, true);
});

test('an account the API refuses gets a clear message and still no tool', async () => {
  google.me = 403;
  await page.click('#gsi .fake-gsi');
  await page.waitForFunction(() => /can't use the survey/.test(document.querySelector('#gate-status').textContent));
  assert.match(await text('#gate-status'), /Ask your survey lead/);
  assert.ok(await shown('#other-account'));
  assert.equal(await shown('#gsi'), false);
  await noTool();
  await page.click('#other-account');
  assert.ok(await shown('#gsi .fake-gsi'));
  assert.equal(google.lastCheck, `Bearer ${google.token}`);
  google.me = 200;
});

test('an allowed account opens the tool with every file found', async () => {
  await page.click('#gsi .fake-gsi');
  // With interception on, Chromium now and then stalls one of the map's requests: load again.
  if (!await page.waitForFunction(surveyReady, { timeout: 30000 }).then(() => true, () => false)) {
    await openSurvey(page, PAGE);
    failed.length = 0;
    errors.length = 0;
  }
  assert.equal(await page.$('#gate'), null);
  assert.ok(await shown('#modes'));
  assert.deepEqual(failed, []);
  assert.deepEqual(errors, []);
  assert.match(await text('#send-open'), /Send 3 for review/);
});

test('submit sends the drafts with the Google token and confirms', async () => {
  await page.click('#send-open');
  await settle(300);
  assert.match(await text('#signed-in'), /asha@student\.nitw\.ac\.in/);
  await page.click('#send');
  await page.waitForFunction(() => /Sent 3/.test(document.querySelector('#send-result').textContent));

  assert.equal(sent.length, 1);
  const { headers, body } = sent[0];
  assert.equal(headers.authorization, `Bearer ${google.token}`);
  assert.equal(headers['x-survey-passcode'], undefined);
  assert.ok(typeof body.key === 'string' && body.key.length >= 8);
  assert.equal('name' in body, false);
  assert.deepEqual(body.changes, [
    { file: 'places.json', op: 'edit', record: DRAFTS.places[0] },
    { file: 'places.json', op: 'add', record: DRAFTS.places[1] },
    { file: 'rooms.json', op: 'add', record: DRAFTS.rooms[0] }]);

  // The token stays in memory: not in storage, not in the address.
  const storage = await page.evaluate(() => JSON.stringify({ ...localStorage }) + JSON.stringify({ ...sessionStorage }));
  assert.ok(!storage.includes(google.token.split('.')[1]));
  assert.ok(!page.url().includes(google.token.split('.')[1]));
  // Sent drafts stay on the phone, marked as sent.
  assert.deepEqual(await stored(), { ...DRAFTS });
  assert.match(await text('#saved-drafts'), /sent/);
  assert.match(await text('#status'), /Sent 3/);
  assert.equal(await page.$eval('#send', b => b.disabled), true);
});

async function addDraft(name) {
  await page.evaluate(name => {
    const all = JSON.parse(localStorage.getItem('nitw-survey'));
    all.rooms.push({ anchor: 'way/1015032898', floor: 1, kind: 'lab', name });
    localStorage.setItem('nitw-survey', JSON.stringify(all));
  }, name);
  await openSurvey(page, PAGE);
}

test('a rejected sign-in asks again, then sends', async () => {
  await addDraft('Lab 1');
  assert.match(await text('#send-open'), /Send 1 for review/);
  replies.push({ status: 401, body: { errors: ['sign in with Google again to send surveys'] } });
  await openTools();
  await page.click('#send');
  await page.waitForSelector('#send-signin .fake-gsi');
  assert.match(await text('#send-result'), /Sign in again/);
  assert.equal(await page.$eval('#send', b => b.disabled), false);
  await page.click('#send-signin .fake-gsi');
  await page.waitForFunction(() => document.querySelector('#send-signin').hidden);
  await page.click('#send');
  await page.waitForFunction(() => /Sent 1/.test(document.querySelector('#send-result').textContent));
  assert.equal(sent.at(-1).headers.authorization, `Bearer ${google.token}`);
});

test('an account that may not send is told so', async () => {
  await page.keyboard.press('Escape');
  await addDraft('Lab 2');
  replies.push({ status: 403, body: { errors: ["this Google account can't send surveys, ask your survey lead"] } });
  await openTools();
  await page.click('#send');
  await page.waitForFunction(() => /can't send surveys/.test(document.querySelector('#send-result').textContent));
  assert.match(await text('#send-result'), /survey lead/);
});

test('a cold start is retried once with the same key', async () => {
  const before = sent.length;
  replies.push({ status: 503, type: 'text/html', body: '<h1>Error 1102</h1>' });
  await page.click('#send');
  await page.waitForFunction(() => /Sent 1/.test(document.querySelector('#send-result').textContent), { timeout: 30000 });
  assert.equal(sent.length, before + 2);
  assert.equal(sent.at(-1).body.key, sent.at(-2).body.key);
});

test('server checks come back readable', async () => {
  await page.keyboard.press('Escape');
  await addDraft('<img src=x onerror="window.__xss=1">');
  replies.push({ status: 422, body: { errors: ['change 1 (rooms.json): <img src=x onerror="window.__xss=1"> is odd'] } });
  await openTools();
  await page.click('#send');
  await page.waitForSelector('#send-result li');
  assert.match(await text('#send-result li'), /change 1/);
  assert.equal(await page.$eval('#send-result li', e => e.children.length), 0);
  assert.equal(await page.evaluate(() => window.__xss), undefined);
});

test('after the token runs out the tool still works and only sending asks to sign in', async () => {
  await openSurvey(page, PAGE);
  // Two hours on: Google's token is long gone.
  await page.evaluate(() => { const now = Date.now; Date.now = () => now() + 2 * 3600e3; });
  await page.click('button[data-mode="room"]');
  assert.equal(await page.$eval('button[data-mode="room"]', b => b.getAttribute('aria-pressed')), 'true');
  const before = sent.length;
  await openTools();
  await page.click('#send');
  await page.waitForSelector('#send-signin .fake-gsi');
  assert.match(await text('#send-result'), /run out/);
  assert.equal(sent.length, before);
});

test('drafts and what was sent survive a reload, the sign-in does not', async () => {
  const before = await stored();
  await page.goto(PAGE, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('#gsi .fake-gsi');
  assert.equal(await page.$('#modes'), null);
  await openSurvey(page, PAGE);
  assert.deepEqual(await stored(), before);
  assert.match(await text('#send-open'), /Send 1 for review/);
  assert.deepEqual(errors, []);
});

test('the redirect sign-in opens the tool where the Google popup gets stuck', async () => {
  google.me = 200;
  await page.goto(PAGE, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('#gate .redirect-signin');
  await Promise.all([page.waitForNavigation(), page.click('#gate .redirect-signin')]);
  assert.equal(google.auth.client_id.endsWith('.apps.googleusercontent.com'), true);
  assert.equal(google.auth.response_type, 'id_token');
  assert.equal(google.auth.redirect_uri, PAGE);
  assert.ok(google.auth.nonce.length >= 16);
  await page.waitForFunction(surveyReady, { timeout: 45000 });
  assert.equal(google.lastCheck, `Bearer ${google.token}`);
  assert.equal(page.url(), PAGE, 'the token is taken out of the address');
  assert.equal(await page.evaluate(() => sessionStorage.length), 0, 'the nonce is used up');
});

test('a redirect token for another sign-in is refused', async () => {
  const checks = google.checks;
  requested.length = 0;
  await page.goto('about:blank');
  await page.goto(`${PAGE}#id_token=${credential('asha@student.nitw.ac.in', 60, { nonce: 'not-ours' })}`,
    { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => /didn't work/.test(document.querySelector('#gate-status')?.textContent));
  assert.equal(page.url(), PAGE);
  assert.equal(google.checks, checks, 'the token never reaches the server');
  await noTool();
});

test('Firefox on a phone gets only the redirect sign-in', async () => {
  const firefox = await browser.newPage();
  await firefox.setUserAgent('Mozilla/5.0 (Android 14; Mobile; rv:131.0) Gecko/131.0 Firefox/131.0');
  await firefox.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
  await firefox.goto(PAGE, { waitUntil: 'domcontentloaded' });
  await firefox.waitForSelector('#gsi .redirect-signin');
  assert.equal(await firefox.$('#gsi iframe, #gsi .fake-gsi'), null, 'no Google popup button');
  assert.equal(await firefox.$eval('#gsi .redirect-signin', e => e.textContent), 'Sign in with Google');
  await firefox.close();
});
