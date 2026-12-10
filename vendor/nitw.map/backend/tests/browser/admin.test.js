import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import puppeteer from 'puppeteer-core';

const PORT = Number(process.env.ADMIN_TEST_PORT ?? 8790);
const BASE = `http://localhost:${PORT}`;
// Node resolves localhost to ::1 first; the dev server listens on 127.0.0.1 only.
const DIRECT = `http://127.0.0.1:${PORT}`;
let server, browser, page;

before(async () => {
  server = spawn('uv', ['run', '--project', 'backend', 'python', 'backend/dev.py', '--port', String(PORT), '--seed'],
    { stdio: 'ignore' });
  for (let i = 0; i < 60; i++) {
    try { if ((await fetch(`${DIRECT}/health`)).ok) break; } catch {}
    await new Promise(r => setTimeout(r, 500));
  }
  browser = await puppeteer.launch({ executablePath: process.env.CHROMIUM_PATH ?? '/usr/bin/chromium-browser', headless: 'new',
    args: ['--no-sandbox', '--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader'] });
  page = await browser.newPage();
});

after(async () => { await browser?.close(); server?.kill(); mapServer?.kill(); });

test('review page lists, shows safely and approves', async () => {
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('dialog', d => d.accept());
  await page.goto(`${BASE}/admin/`, { waitUntil: 'networkidle0' });

  await page.waitForSelector('#list button');
  assert.match(await page.$eval('#status', el => el.textContent), /1 waiting/);
  await page.click('#list button');
  await page.waitForSelector('#detail:not([hidden])');

  assert.equal(await page.$eval('#d-title', el => el.textContent), '<img src=x onerror="window.__xss=1">');
  assert.equal(await page.$eval('#d-title', el => el.children.length), 0);
  assert.equal(await page.evaluate(() => window.__xss), undefined);
  assert.equal(await page.$eval('#d-poster', el => !el.hidden && el.complete), true);

  await page.click('#approve');
  await page.waitForFunction(() => document.querySelector('#status').textContent.startsWith('Approved'));
  assert.match(await page.$eval('#status', el => el.textContent), /Approved/);
  assert.equal(await page.$$eval('#list button', els => els.length), 0);

  const feed = await (await fetch(`${DIRECT}/files/events.json`)).json();
  assert.equal(feed.length, 1);
  assert.equal(feed[0].title, '<img src=x onerror="window.__xss=1">');
  assert.deepEqual(errors, []);
});

test('reviewers edit an event, approve it, then take it down', async () => {
  // The dev server treats every request as signed in and every spam check as passed.
  const { venues } = await (await fetch(`${DIRECT}/admin/api/venues`)).json();
  const start = new Date(Date.now() + 5 * 86400e3);
  start.setUTCHours(12, 30, 0, 0); // 18:00 in Warangal
  const end = new Date(start.getTime() + 3 * 3600e3);
  const ist = d => new Date(d.getTime() + 5.5 * 3600e3).toISOString().slice(0, 19) + '+05:30';
  const created = await fetch(`${DIRECT}/v1/events`, { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'club@nitw.ac.in', organizer: 'Drama Club', title: 'Draft title', category: 'culture',
      anchor: venues[0].anchor, startsAt: ist(start), endsAt: ist(end), turnstile: 'dev' }) });
  assert.equal(created.status, 201);

  await page.emulateTimezone('UTC');
  await page.goto(`${BASE}/admin/`, { waitUntil: 'networkidle0' });
  await page.waitForSelector('#list button');
  await page.click('#list button');
  await page.waitForSelector('#detail:not([hidden])');
  await page.click('#edit');
  await page.waitForSelector('#edit-form:not([hidden])');
  assert.equal(await page.$eval('#e-start', e => e.value), ist(start).slice(0, 16));
  assert.equal(await page.$eval('#e-venue', e => e.value), venues[0].name);
  await page.$eval('#e-title', e => { e.value = 'Edited title'; });
  await page.select('#e-show', '3');
  // A fest stall that is up today is a venue too.
  const offered = await page.$$eval('#venue-list option', os => os.map(o => o.value));
  assert.ok(offered.includes('Dev fest stall'), 'the stall is offered');
  await page.$eval('#e-venue', e => { e.value = 'Dev fest stall'; });
  await page.click('#e-save');
  await page.waitForFunction(() => document.querySelector('#d-title').textContent === 'Edited title');
  assert.equal(await page.$eval('#d-venue', e => e.textContent), 'Dev fest stall');

  await page.click('#approve');
  await page.waitForFunction(() => document.querySelector('#status').textContent.startsWith('Approved'));
  const feed = await (await fetch(`${DIRECT}/files/events.json`)).json();
  const edited = feed.find(e => e.title === 'Edited title');
  assert.ok(edited);
  assert.equal(Date.parse(edited.startsAt) - Date.parse(edited.showFrom), 3 * 86400e3);
  assert.equal(edited.anchor, 'stall-dev');

  await page.click('#tab-published');
  await page.waitForSelector('#published:not([hidden]) .pub-row');
  const rows = await page.$$eval('.pub-row', els => els.map(e => e.textContent));
  assert.ok(rows.some(r => r.includes('Edited title')), rows.join('|'));
  const before = rows.length;
  await page.click('.pub-row:last-child .takedown');
  await page.waitForFunction(n => document.querySelectorAll('.pub-row').length === n - 1, {}, before);
  const after = await (await fetch(`${DIRECT}/files/events.json`)).json();
  assert.equal(after.some(e => e.title === 'Edited title'), false);
});

test('a published event is edited from the Published tab', async () => {
  const { venues } = await (await fetch(`${DIRECT}/admin/api/venues`)).json();
  const start = new Date(Date.now() + 86400e3);
  const ist = d => new Date(d.getTime() + 5.5 * 3600e3).toISOString().slice(0, 19) + '+05:30';
  const created = await (await fetch(`${DIRECT}/v1/events`, { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'club@nitw.ac.in', organizer: 'Quiz Club', title: 'Live before', category: 'talk',
      anchor: venues[0].anchor, startsAt: ist(start), endsAt: ist(new Date(start.getTime() + 3600e3)), turnstile: 'dev' }) })).json();
  await page.goto(`${BASE}/admin/`, { waitUntil: 'networkidle0' });
  // Writes must come from the admin page's own origin.
  assert.equal(await page.evaluate(id => fetch(`/admin/api/submissions/${id}/approve`, { method: 'POST',
    headers: { 'Content-Type': 'application/json' }, body: '{}' }).then(r => r.status), created.id), 200);
  await page.click('#tab-published');
  await page.waitForSelector('#published:not([hidden]) .pub-row');
  const rows = await page.$$('.pub-row');
  for (const row of rows) {
    if ((await row.$eval('strong', e => e.textContent)) === 'Live before') { await (await row.$('.pub-edit')).click(); break; }
  }
  await page.waitForSelector('#edit-form:not([hidden])');
  assert.equal(await page.$eval('#e-title', e => e.value), 'Live before');
  await page.$eval('#e-title', e => { e.value = 'Live after'; });
  await page.click('#e-save');
  await page.waitForFunction(() => document.querySelector('#d-title').textContent === 'Live after');
  await page.click('#approve');
  await page.waitForFunction(() => document.querySelector('#status').textContent.startsWith('Approved'));
  const feed = await (await fetch(`${DIRECT}/files/events.json`)).json();
  assert.ok(feed.some(e => e.title === 'Live after'));
  assert.ok(!feed.some(e => e.title === 'Live before'));
});

test('approving opens the next event, and a marked one waits till last', async () => {
  const { venues } = await (await fetch(`${DIRECT}/admin/api/venues`)).json();
  const start = new Date(Date.now() + 2 * 86400e3);
  const ist = d => new Date(d.getTime() + 5.5 * 3600e3).toISOString().slice(0, 19) + '+05:30';
  for (const title of ['Queue one', 'Queue two', 'Queue three']) {
    const res = await fetch(`${DIRECT}/v1/events`, { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'club@nitw.ac.in', organizer: 'Quiz Club', title, category: 'talk', anchor: venues[0].anchor,
        startsAt: ist(start), endsAt: ist(new Date(start.getTime() + 3600e3)), turnstile: 'dev' }) });
    assert.equal(res.status, 201);
  }
  await page.goto(`${BASE}/admin/`, { waitUntil: 'networkidle0' });
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: 'networkidle0' });
  await page.waitForSelector('#list button');
  const titles = await page.$$eval('#list strong', els => els.map(e => e.textContent));
  await page.click('#list button');
  await page.waitForFunction(t => document.querySelector('#d-title').textContent === t, {}, titles[0]);

  await page.click('#mark');
  await page.waitForFunction(t => document.querySelector('#d-title').textContent === t, {}, titles[1]);
  assert.equal(await page.$eval('#list button.marked strong', e => e.textContent), titles[0]);

  await page.click('#approve');
  await page.waitForFunction(t => document.querySelector('#d-title').textContent === t, {}, titles[2]);
  await page.click('#approve');
  await page.waitForFunction(t => document.querySelector('#d-title').textContent === t, {}, titles[0]);
  assert.equal(await page.$eval('#mark', e => e.textContent), 'Unmark');
  await page.click('#mark');
  await page.waitForFunction(() => !document.querySelector('#list button.marked'));
  await page.click('#approve');
  await page.waitForFunction(() => document.querySelector('#detail').hidden);
});

const survey = (credential, changes) => fetch(`${DIRECT}/v1/survey`, { method: 'POST',
  headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${credential}` },
  body: JSON.stringify({ changes: changes.map(([file, record]) => ({ file, op: 'add', record })) }) });

// The dev server's map origin is http://localhost:8765. Nothing listens there in a test, so the page's
// requests to it are answered from this checkout, served on another port, and the preview is the real map.
const MAP = 'http://localhost:8765';
const MAP_PORT = PORT + 3;
let mapServer, spage;
const count = () => spage.$eval('#survey-count', e => e.textContent);
const frame = async () => (await spage.$('#survey-map iframe')).contentFrame();
const previewing = async n => (await frame()).waitForFunction(n => document.documentElement.dataset.preview === String(n),
  { timeout: 40000 }, n);

// Like tests/browser/open-map.js: with interception on, Chromium now and then stalls one of the map's
// requests, so a map that never starts is loaded again.
async function openSurveyTab() {
  for (let attempt = 1; ; attempt++) {
    await spage.goto(`${BASE}/admin/`, { waitUntil: 'networkidle0' });
    await spage.click('#tab-survey');
    await spage.waitForSelector('#survey-map iframe');
    const started = await (await frame()).waitForFunction(() => window.ui && document.getElementById('startup').hidden,
      { timeout: 20000 }).then(() => true, () => false);
    if (started) return;
    if (attempt === 3) throw new Error('the map did not start after 3 loads');
  }
}

test('surveys are reviewed one at a time over the real map', async () => {
  mapServer = spawn('python3', ['-m', 'http.server', String(MAP_PORT)], { stdio: 'ignore' });
  await new Promise(r => setTimeout(r, 800));
  spage = await browser.newPage();
  spage.on('dialog', d => (spage.declines ? d.dismiss() : d.accept()));
  const errors = [];
  spage.on('pageerror', e => errors.push(e.message));
  await spage.setRequestInterception(true);
  spage.on('request', async request => {
    if (!request.url().startsWith(`${MAP}/`)) return request.continue();
    const local = await fetch(request.url().replace(MAP, `http://127.0.0.1:${MAP_PORT}`)).catch(() => null);
    if (!local) return request.respond({ status: 502, body: '' });
    request.respond({ status: local.status, contentType: local.headers.get('content-type') ?? undefined,
      body: Buffer.from(await local.arrayBuffer()) });
  });

  const { venues } = await (await fetch(`${DIRECT}/admin/api/venues`)).json();
  const hall = venues.find(v => v.name === 'Seminar Hall Complex').anchor;
  assert.equal((await survey('dev-ravi', [['places.json', { anchor: venues[1].anchor, category: 'academic' }],
    ['rooms.json', { anchor: hall, floor: 0, kind: 'lab', name: 'Survey Lab 7', at: [79.5297101, 17.9836162] }]])).status, 201);
  assert.equal((await survey('dev-surveyor', [['rooms.json', { anchor: hall, floor: 0, kind: 'office', name: 'Office A' }],
    ['rooms.json', { anchor: hall, floor: 0, kind: 'office', name: 'Office B' }],
    ['rooms.json', { anchor: hall, floor: 0, kind: 'office', name: '<b onmouseover="window.__xss=1">Office C</b>' }]])).status, 201);

  await spage.setViewport({ width: 1280, height: 800 });
  await openSurveyTab();
  await spage.waitForFunction(() => document.querySelector('#survey-count').textContent === '1 of 3');
  assert.equal(await spage.$eval('#survey-map iframe', f => f.src), `${MAP}/?preview=survey&admin-port=${PORT}`);
  assert.equal(await spage.$eval('#survey-email', e => e.textContent), 'surveyor@student.nitw.ac.in');
  assert.equal(await spage.$eval('#survey-prev', b => b.disabled), true);
  await previewing(3);
  const box = await spage.$eval('#survey-map', e => e.getBoundingClientRect().toJSON());
  assert.ok(box.width >= 900 && box.bottom <= 800, JSON.stringify(box));
  await new Promise(r => setTimeout(r, 1500));

  // Next and previous reuse the same map: it gets the new change list, it doesn't reload.
  await (await frame()).evaluate(() => { window.sameMap = true; });
  await spage.click('#survey-next');
  assert.equal(await count(), '2 of 3');
  assert.equal(await spage.$eval('#survey-email', e => e.textContent), 'ravi@nitw.ac.in');
  await previewing(2);
  await spage.keyboard.press('ArrowRight');
  assert.equal(await count(), '3 of 3');
  assert.equal(await spage.$eval('#survey-next', b => b.disabled), true);
  await previewing(3);
  assert.equal(await spage.$eval('#survey-changes li:nth-child(3) strong', el => el.textContent),
    '<b onmouseover="window.__xss=1">Office C</b>');
  assert.equal(await spage.$eval('#survey-changes li:nth-child(3) strong', el => el.children.length), 0);
  await spage.keyboard.press('ArrowLeft');
  assert.equal(await count(), '2 of 3');
  await previewing(2);
  assert.equal(await (await frame()).evaluate(() => window.sameMap), true);

  // Clicking a change flies the map there and opens the room.
  await spage.click('#survey-changes li:nth-child(2) .change-focus');
  await (await frame()).waitForFunction(() => document.getElementById('detail-name')?.textContent.includes('Survey Lab 7'));

  // On a phone the panel would cover the map, so the map only flies there.
  await spage.setViewport({ width: 390, height: 844 });
  await (await frame()).waitForFunction(() => innerWidth < 400);
  await spage.click('#survey-changes li:nth-child(2) .change-focus');
  await (await frame()).waitForFunction(() => document.getElementById('detail').hidden);
  await new Promise(r => setTimeout(r, 1500));
  await spage.setViewport({ width: 1280, height: 800 });
  assert.equal(await spage.evaluate(() => window.__xss), undefined);
  assert.deepEqual(errors, []);
});

const lines = () => spage.$$eval('#survey-changes .change-focus', els => els.map(e => e.getAttribute('aria-label')));
const card = n => `#survey-changes > li:nth-child(${n})`;
const stored = async () => (await (await fetch(`${DIRECT}/admin/api/survey`)).json()).items[0];

test('each change says what it is about in plain words', async () => {
  for (let i = 0; i < 2; i++) await spage.keyboard.press('ArrowLeft');
  assert.equal(await count(), '1 of 3');
  await previewing(3);
  assert.deepEqual(await lines(), [
    'New room · Room 101 "Raman Hall" · Seminar hall · Seminar Hall Complex, ground floor',
    'New cabin cluster · Cluster B · NITW Auditorium, first floor · 5 cabins',
    'Edit building · Central Library, NITW']);
  const cabins = await spage.$$eval(`${card(2)} .cabin-list li`, els => els.map(e => e.textContent));
  assert.equal(cabins.length, 5);
  assert.equal(cabins[0], 'C-21 · Prof. K. V. Rao · Left wall');
  assert.equal(await spage.$$eval(`${card(2)} .fp-cabin`, els => els.length), 5);
  const fields = await spage.$$eval(`${card(3)} .change-fields > div`, els => els.map(e => e.textContent));
  assert.deepEqual(fields, ['Floors—→3', 'Short name—→CL', 'Note—→Reading hall open till midnight in exam weeks']);
  // The raw record is there, but only behind Technical details.
  const tech = await spage.$eval(card(1), li => ({ shown: li.innerText, open: li.querySelector('details.tech').open,
    raw: li.querySelector('details.tech pre').textContent }));
  assert.equal(tech.open, false);
  assert.ok(!tech.shown.includes('rooms.json') && !tech.shown.includes('{'), tech.shown);
  assert.match(tech.raw, /"room": "101"/);
  await spage.setViewport({ width: 1280, height: 800 });
  await new Promise(r => setTimeout(r, 800));
});

test('a reviewer edits a change, and the card and the preview follow', async () => {
  await spage.click(`${card(1)} .change-edit`);
  await spage.waitForSelector(`${card(1)} form.change-form:not([hidden])`);
  assert.match(await spage.$eval(`${card(1)} form`, f => f.textContent), /Move on map/);
  assert.equal(await spage.$eval(`${card(1)} [name=name]`, e => e.value), 'Raman Hall');
  assert.equal(await spage.$eval(`${card(1)} [name=room]`, e => e.value), '101');
  await spage.$eval(`${card(1)} [name=name]`, e => { e.value = 'Raman Seminar Hall'; });
  await spage.select(`${card(1)} [name=kind]`, 'classroom');
  await spage.click(`${card(1)} .change-save`);
  await spage.waitForFunction(() => document.querySelector('#survey-changes .change-focus').getAttribute('aria-label')
    .includes('Raman Seminar Hall'));
  assert.equal((await lines())[0], 'New room · Room 101 "Raman Seminar Hall" · Classroom · Seminar Hall Complex, ground floor');
  const saved = await stored();
  assert.equal(saved.changes[0].record.name, 'Raman Seminar Hall');
  assert.equal(saved.email, 'surveyor@student.nitw.ac.in');
  await spage.click(`${card(1)} .change-focus`);
  await (await frame()).waitForFunction(() => document.getElementById('detail-name')?.textContent.includes('Raman Seminar Hall'),
    { timeout: 20000 });

  // Cluster rows: edit a teacher, add a cabin.
  await spage.click(`${card(2)} .change-edit`);
  await spage.$eval(`${card(2)} .cabin-row:nth-child(1) [name=teacher]`, e => { e.value = 'Dr. S. Rao'; });
  await spage.click(`${card(2)} .cabin-add`);
  await spage.$eval(`${card(2)} .cabin-row:last-child [name=room]`, e => { e.value = 'C-26'; });
  await spage.select(`${card(2)} .cabin-row:last-child [name=wall]`, 'back');
  await spage.click(`${card(2)} .change-save`);
  await spage.waitForFunction(() => document.querySelectorAll('#survey-changes > li:nth-child(2) .cabin-list li').length === 6);
  assert.equal((await lines())[1], 'New cabin cluster · Cluster B · NITW Auditorium, first floor · 6 cabins');
  assert.equal((await stored()).changes[1].record.cabins[0].teacher, 'Dr. S. Rao');
});

// The frame's map is projected to a pixel inside the iframe, then clicked on the review page.
async function tapMap(at) {
  const map = await frame();
  await map.waitForFunction(() => !map.isMoving(), { timeout: 10000 });
  const box = await spage.$eval('#survey-map iframe', f => f.getBoundingClientRect().toJSON());
  const { x, y } = await map.evaluate(at => map.project(at), at);
  await spage.mouse.click(box.left + x, box.top + y);
}

test('a reviewer moves a room on the map before saving', async () => {
  const inside = [79.5298, 17.98361];
  await spage.click(`${card(1)} .change-edit`);
  assert.match(await spage.$eval(`${card(1)} .change-spot`, e => e.textContent), /79\.5297101, 17\.9836162/);
  await spage.click(`${card(1)} .change-move`);
  await (await frame()).waitForSelector('.preview-pick:not([hidden])');
  await tapMap([79.52985, 17.98372]);
  await (await frame()).waitForFunction(() => document.querySelector('.preview-pick').textContent.includes('outside'));
  await tapMap(inside);
  await spage.waitForFunction(() => !document.querySelector('#survey-changes > li:nth-child(1) .change-spot')
    .textContent.includes('79.5297101'));
  const spot = await spage.$eval(`${card(1)} .change-spot`, e => e.textContent);
  assert.match(spot, /moved/);
  await spage.click(`${card(1)} .change-save`);
  await spage.waitForFunction(() => document.querySelector('#status').textContent.startsWith('Saved'));
  const at = (await stored()).changes[0].record.at;
  assert.ok(Math.abs(at[0] - inside[0]) < 5e-6 && Math.abs(at[1] - inside[1]) < 5e-6, JSON.stringify(at));
  assert.match(await spage.$eval(card(1), li => li.querySelector('details.tech pre').textContent), new RegExp(String(at[0])));
  await (await frame()).waitForFunction(at => map.getSource('preview').getData().then(d => d.features.some(f =>
    f.geometry.type === 'Point' && f.geometry.coordinates[0] === at[0] && f.geometry.coordinates[1] === at[1])), {}, at);
});

test('an invalid edit is refused next to the form and nothing is stored', async () => {
  await spage.click(`${card(2)} .change-edit`);
  await spage.$eval(`${card(2)} [name=name]`, e => { e.value = ''; });
  await spage.click(`${card(2)} .change-save`);
  await spage.waitForSelector(`${card(2)} .change-errors li`);
  assert.match(await spage.$eval(`${card(2)} .change-errors`, e => e.textContent), /a cluster needs a name/);
  assert.equal(await spage.$eval(`${card(2)} form`, f => f.hidden), false);
  assert.equal((await stored()).changes[1].record.name, 'Cluster B');
  await spage.click(`${card(2)} .change-cancel`);
  assert.equal(await spage.$eval(`${card(2)} form`, f => f.hidden), true);
});

test('a reviewer removes a change from the survey', async () => {
  spage.declines = true;
  await spage.click(`${card(3)} .change-remove`);
  spage.declines = false;
  await new Promise(r => setTimeout(r, 300));
  assert.equal((await lines()).length, 3);
  await spage.click(`${card(3)} .change-remove`);
  await spage.waitForFunction(() => document.querySelectorAll('#survey-changes > li').length === 2);
  await previewing(2);
  assert.equal((await stored()).changes.length, 2);
  await spage.keyboard.press('ArrowRight');
  assert.equal(await count(), '2 of 3');
});

test('approving asks first, then moves on to the next survey', async () => {
  assert.equal(await count(), '2 of 3');
  const before = (await (await fetch(`${DIRECT}/dev/commits`)).json()).commits.length;
  spage.declines = true;
  await spage.click('#survey-approve');
  spage.declines = false;
  await new Promise(r => setTimeout(r, 500));
  assert.equal(await count(), '2 of 3');
  assert.equal((await (await fetch(`${DIRECT}/dev/commits`)).json()).commits.length, before);
  await spage.click('#survey-approve');
  await spage.waitForFunction(() => document.querySelector('#status').textContent.startsWith('Committed'));
  assert.equal(await count(), '2 of 2');
  assert.match(await spage.$eval('#survey-changes', e => e.textContent), /Office A/);
  await previewing(3);
  const { commits } = await (await fetch(`${DIRECT}/dev/commits`)).json();
  assert.match(commits.at(-1).message, /^survey: 2 changes from 1 survey/);
  assert.ok(!commits.at(-1).message.includes('@'));
});

test('a survey that fails the checks shows why and stays', async () => {
  assert.equal((await survey('dev-surveyor', [['rooms.json', { anchor: 'way/1', floor: 0, kind: 'lab', name: 'Nowhere Lab' }]])).status, 201);
  await openSurveyTab();
  await spage.waitForFunction(() => document.querySelector('#survey-count').textContent === '1 of 3');
  await spage.keyboard.press('ArrowRight');
  await spage.keyboard.press('ArrowRight');
  assert.equal(await count(), '3 of 3');
  await spage.click('#survey-approve');
  await spage.waitForSelector('#survey-errors li');
  assert.match(await spage.$eval('#survey-errors', el => el.textContent), /way\/1 does not resolve/);
  assert.equal(await count(), '3 of 3');
  assert.equal(await spage.$eval('#survey-approve', b => b.disabled), false);

  // With its only change removed, a survey can only be rejected.
  await spage.click(`${card(1)} .change-remove`);
  await spage.waitForFunction(() => !document.querySelector('#survey-changes > li'));
  assert.equal(await spage.$eval('#survey-approve', b => b.disabled), true);
  assert.match(await spage.$eval('#survey-when', e => e.textContent), /no changes left/);
  assert.equal(await spage.$eval('#survey-reject', b => b.disabled), false);
});

test('rejecting moves on, and an empty queue says so', async () => {
  await spage.click('#survey-reject');
  await spage.waitForFunction(() => document.querySelector('#status').textContent.startsWith('Rejected'));
  assert.equal(await count(), '2 of 2');
  for (const left of ['1 of 1', null]) {
    await spage.click('#survey-reject');
    await spage.waitForFunction(left => left ? document.querySelector('#survey-count').textContent === left
      : !document.querySelector('#survey-empty').hidden, {}, left);
  }
  assert.equal(await spage.$eval('#survey-empty', e => e.textContent), 'Nothing left to review.');
  assert.equal(await spage.$eval('#survey-review', e => e.hidden), true);
});

test('cabins, paths, features and works read in plain words too', async () => {
  const { venues } = await (await fetch(`${DIRECT}/admin/api/venues`)).json();
  const hall = venues.find(v => v.name === 'Seminar Hall Complex').anchor;
  assert.equal((await survey('dev-surveyor', [
    ['rooms.json', { anchor: hall, floor: 1, kind: 'cabin', room: 'C-20', teacher: 'Prof. K. V. Rao' }],
    ['paths.json', { type: 'Feature', geometry: { type: 'LineString', coordinates: [[79.53, 17.98], [79.53, 17.98108]] },
      properties: { highway: 'footway', access: 'open' } }],
    ['features.json', { type: 'Feature', geometry: { type: 'Point', coordinates: [79.5312, 17.9831] },
      properties: { amenity: 'bicycle_parking', category: 'parking', capacity: 40, covered: true } }],
    ['construction.json', { anchor: hall, since: '2026-11-03', until: '2027-03-01' }]])).status, 201);
  await openSurveyTab();
  await spage.waitForFunction(() => document.querySelector('#survey-count').textContent === '1 of 1');
  assert.deepEqual(await lines(), [
    'New cabin · C-20 · Prof. K. V. Rao · Seminar Hall Complex, first floor',
    'New path · footway · open · about 120 m',
    'New cycle parking · capacity 40 · covered',
    'New construction · Seminar Hall Complex · since 3 Nov 2026 · until 1 Mar 2027']);
  await previewing(4);
  await spage.click('#survey-reject');
  await spage.waitForFunction(() => !document.querySelector('#survey-empty').hidden);
});
