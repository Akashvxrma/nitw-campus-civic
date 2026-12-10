import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import puppeteer from 'puppeteer-core';
import { PORT, SITE } from './open-map.js';

let server, browser, page;
before(async () => {
  server = spawn('python3', ['-m', 'http.server', PORT], { stdio: 'ignore' });
  await new Promise(r => setTimeout(r, 800));
  browser = await puppeteer.launch({ executablePath: process.env.CHROMIUM_PATH ?? '/usr/bin/chromium-browser',
    headless: 'new', args: ['--no-sandbox', '--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader'] });
  page = await browser.newPage();
  await page.evaluateOnNewDocument(() => { try { localStorage.setItem('nitw-map:tour', 'seen'); } catch {} });
  page.on('console', msg => { if (msg.type() === 'error') console.error('browser:', msg.text()); });
  page.on('pageerror', error => console.error('page:', error.message));
  page.on('requestfailed', request => console.error('request:', request.url(), request.failure()?.errorText));
  await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
  await page.goto(`${SITE}/index.html`, { waitUntil: 'networkidle0' });
  await page.waitForFunction(() => window.ui && document.getElementById('startup').hidden);
});
after(async () => { await browser?.close(); server?.kill(); });

const query = async text => page.$eval('#search-input', (e, value) => {
  e.value = value; e.dispatchEvent(new Event('input'));
}, text);

test('the brand marks do different jobs and the credit sits below the mobile dock', async () => {
  await page.setViewport({ width: 585, height: 684, isMobile: true, hasTouch: true });
  const bounds = await page.evaluate(() => {
    const credit = document.getElementById('colophon').getBoundingClientRect();
    const dock = document.getElementById('dock').getBoundingClientRect();
    return { creditTop: credit.top, dockBottom: dock.bottom,
      project: document.getElementById('wordmark').getAttribute('href'),
      author: document.getElementById('colophon').getAttribute('href'),
      favicon: document.querySelector('link[rel="icon"][sizes="32x32"]')?.getAttribute('href') };
  });
  assert.ok(bounds.creditTop >= bounds.dockBottom);
  assert.equal(bounds.project, 'https://github.com/sdc-nitw/nitw.map');
  assert.equal(bounds.author, 'https://github.com/x4r5h');
  assert.match(bounds.favicon, /^images\/branding\/favicon-32\.png/);
  await page.click('#sdc-mark');
  assert.equal(await page.$eval('#about-sheet', e => e.hidden), false, 'the club mark opens About');
  assert.match(await page.$eval('#about-sheet', e => e.textContent), /Software Development Club, NIT Warangal/);
  assert.equal(await page.$eval('#about-add-event', e => [e.textContent.trim(), e.getAttribute('href')].join(' -> ')),
    "Add your club's event -> events/new/");
  const centred = await page.evaluate(() => {
    const r = document.getElementById('about-sheet').getBoundingClientRect();
    return Math.abs((r.x + r.width / 2) - innerWidth / 2) < 2
        && Math.abs((r.y + r.height / 2) - innerHeight / 2) < 2;
  });
  assert.ok(centred, 'About should sit in the middle of the screen');
  await page.keyboard.press('Escape');
  await new Promise(r => setTimeout(r, 2500));
  await page.screenshot({ path: '/tmp/campus-brand-dark.png' });
  await page.click('#dock-theme');
  await new Promise(r => setTimeout(r, 500));
  await page.screenshot({ path: '/tmp/campus-brand-light.png' });
  await page.click('#dock-theme');
  await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
});

test('mobile search finds a misspelling, uses icons and supports keyboard selection', async () => {
  await page.click('#dock-search');
  await query('libary');
  assert.match(await page.$eval('#search-results', e => e.textContent), /Library/);
  assert.ok(await page.$('#search-results svg'));
  await page.focus('#search-input');
  await page.keyboard.press('ArrowDown');
  assert.equal(await page.evaluate(() => document.activeElement.className), 'search-result');
  await page.keyboard.press('Enter');
  assert.equal(await page.$eval('#detail', e => e.hidden), false);
  await page.keyboard.press('Escape');
  assert.equal(await page.evaluate(() => document.activeElement.id), 'dock-search');
});

test('room filter shows surveyed room context and hides demo rooms', async () => {
  await page.click('#dock-search');
  await page.click('[data-kind="rooms"]');
  await query('seminar');
  assert.ok((await page.$$('#search-results button')).length > 0);
  assert.match(await page.$eval('#search-results .result-meta', e => e.textContent), /floor/i);
  await query('HOD Cabin');
  assert.equal((await page.$$('#search-results button')).length, 0);
  await query('seminar');
  await page.screenshot({ path: '/tmp/campus-search-mobile.png' });
  await page.keyboard.press('Escape');
});

test('shared routes preserve the destination entrance metadata', async () => {
  const hit = await page.evaluate(() => navigation.index.find(h => h.gates?.length > 1));
  assert.ok(hit, 'real campus needs a building with multiple entrances');
  const url = new URL(`${SITE}/index.html`);
  url.searchParams.set('to', hit.name);
  await page.goto(url.toString(), { waitUntil: 'networkidle0' });
  await page.waitForFunction(() => window.navigation);
  assert.deepEqual(await page.evaluate(() => navigation.state.to.gates), hit.gates);
});

test('a failed data request displays recovery and retry succeeds', async () => {
  // Reuses the open page: a second map in another tab can stall the shared
  // software GPU process on small CI machines and freeze both tabs.
  await page.setRequestInterception(true);
  const block = request => request.url().endsWith('/data/curated/rooms.json') ? request.abort() : request.continue();
  page.on('request', block);
  await page.goto(`${SITE}/index.html`, { waitUntil: 'networkidle0' });
  await page.waitForFunction(() => !document.getElementById('startup-retry').hidden);
  assert.match(await page.$eval('#startup-message', e => e.textContent), /Could not load/);
  page.off('request', block);
  await page.setRequestInterception(false);
  await Promise.all([page.waitForNavigation({ waitUntil: 'networkidle0' }), page.click('#startup-retry')]);
  await page.waitForFunction(() => window.ui && document.getElementById('startup').hidden);
});

test('mobile search is one compact panel above the keyboard, and room directions open independently', async () => {
  await page.evaluate(() => window.ui.closeSheets());
  await page.click('#dock-search');
  assert.equal(await page.$eval('#search-sheet .search-cancel', e => getComputedStyle(e).display !== 'none'), true, 'Cancel closes it');
  assert.equal(await page.$eval('#search-sheet .sheet-head', e => getComputedStyle(e).display), 'none', 'no heading, just the results and the box');
  await page.click('[data-kind="rooms"]');
  await query('seminar');
  const roomName = await page.$eval('#search-results .result-name', e => e.textContent);
  const roomFloor = await page.$eval('#search-results .result-meta', e => e.textContent);
  await page.click('#search-results .search-directions');
  assert.equal(await page.$eval('#route-sheet', e => e.hidden), false);
  assert.match(roomFloor, /floor/i);
  const routeLabel = await page.$eval('#route-to', e => e.value);
  assert.ok(routeLabel.includes(roomName));
  assert.match(routeLabel, /floor/i);
});

test('desktop search stays available while inspecting a result', async () => {
  await page.setViewport({ width: 1280, height: 900, isMobile: false });
  await page.waitForFunction(() => window.ui && document.getElementById('startup').hidden);
  await page.evaluate(() => window.ui.closeSheets());
  await page.click('#dock-search');
  await page.click('[data-kind="all"]');
  await query('library');
  await page.click('#search-results .search-result');
  assert.equal(await page.$eval('#search-sheet', e => e.hidden), false);
  assert.equal(await page.$eval('#detail', e => e.hidden), false);
  await page.screenshot({path:'/tmp/campus-search-desktop-updated.png'});
});
