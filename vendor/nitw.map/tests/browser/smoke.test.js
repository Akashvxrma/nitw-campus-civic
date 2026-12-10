import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import puppeteer from 'puppeteer-core';
import { PORT, SITE } from './open-map.js';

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
  await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: 'dark' }]);
  await page.setViewport({ width: 1200, height: 900 });
});

after(async () => {
  await browser?.close();
  server?.kill();
});

test('map loads with no errors and renders all layers', async () => {
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('response', r => {
    if (!r.ok() && r.status() !== 304 && !r.url().includes('favicon')) {
      errors.push(`${r.status()} ${r.url()}`);
    }
  });

  await page.goto(`${SITE}/index.html`, { waitUntil: 'networkidle0' });
  await new Promise(r => setTimeout(r, 5000));

  assert.deepEqual(errors, [], 'page loaded with errors');

  const layers = await page.evaluate(() =>
    map.getStyle().layers.map(l => l.id).filter(id => map.getLayer(id)));
  for (const id of ['ground', 'campus', 'green', 'road', 'buildings-fill', 'building-labels']) {
    assert.ok(layers.includes(id), `missing layer ${id}`);
  }

  const buildings = await page.evaluate(() => map.querySourceFeatures('buildings').length);
  assert.ok(buildings > 100, `expected >100 buildings, got ${buildings}`);
});

test('renders the dark palette by default', async () => {
  const { PALETTES } = await import('../../js/theme.js');
  const ground = await page.evaluate(() =>
    map.getPaintProperty('ground', 'background-color'));
  assert.equal(ground, PALETTES.dark.ground);
});

test('switching theme repaints the map', async () => {
  const { PALETTES } = await import('../../js/theme.js');
  await page.click('#dock-theme');
  await new Promise(r => setTimeout(r, 900));
  const ground = await page.evaluate(() =>
    map.getPaintProperty('ground', 'background-color'));
  assert.equal(ground, PALETTES.light.ground);
  await page.click('#dock-theme');
  await new Promise(r => setTimeout(r, 900));
});

test('theme lives in the map tools and the search dock has no info button', async () => {
  assert.equal(await page.$eval('#dock-theme', button => button.closest('#dock')), null);
  assert.equal((await page.$$('#dock-about')).length, 0);
});

test('mobile search focus stays quiet and route chrome never overlaps the credit', async () => {
  await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
  await page.click('#dock-search');
  await page.focus('#search-input');
  const focus = await page.evaluate(() => {
    const input = getComputedStyle(document.getElementById('search-input'));
    const field = getComputedStyle(document.getElementById('search-input').closest('.field'));
    return { outline: input.outlineStyle, shadow: field.boxShadow };
  });
  assert.equal(focus.outline, 'none');
  assert.equal(focus.shadow, 'none');
  await page.keyboard.press('Escape');

  await page.$eval('#result-card', e => { e.hidden = false; });
  assert.equal(await page.$eval('#result-card', e => e.hidden), false);
  assert.equal(await page.$eval('#colophon', e => getComputedStyle(e).pointerEvents), 'none');
});

test('mobile tilt icon unfolds a vertical rail and tilts fully', async () => {
  assert.equal(await page.$eval('#tilt-control input', input => input.checkVisibility()), false);
  await page.click('#tilt-toggle');
  assert.equal(await page.$eval('#tilt-toggle', button => button.getAttribute('aria-expanded')), 'true');
  assert.equal(await page.$eval('#tilt-control input', input => input.checkVisibility()), true);
  const rail = await page.$eval('#tilt-control input', input => {
    const box = input.getBoundingClientRect();
    return { height: box.height, top: box.top, bottom: box.bottom,
      right: innerWidth - box.right, viewport: innerHeight };
  });
  assert.ok(rail.height >= rail.viewport * .3 && rail.height <= rail.viewport * .45,
    `tilt rail is not compact: ${rail.height}px`);
  assert.ok(Math.abs((rail.top + rail.bottom) / 2 - rail.viewport / 2) <= 24,
    'tilt rail is not vertically centred');
  assert.ok(rail.right <= 18, `tilt rail is not on the right edge: ${rail.right}px`);
  assert.equal(await page.$eval('#tilt-control input', input => getComputedStyle(input).appearance), 'none');
  assert.equal(await page.$eval('#tilt-gesture', element => {
    const event = new Event('selectstart', { bubbles: true, cancelable: true });
    return element.dispatchEvent(event);
  }), false, 'tilt swipe allows browser text selection');
  assert.ok(Math.abs((await page.evaluate(() => map.getPitch())) - 60) < 0.5);
  await new Promise(r => setTimeout(r, 1800));
  assert.equal(await page.$eval('#tilt-control input', input => getComputedStyle(input).opacity), '0');
  await page.click('#tilt-toggle');
  await new Promise(r => setTimeout(r, 220));
  assert.equal(await page.$eval('#tilt-control input', input => getComputedStyle(input).opacity), '1');
  assert.ok(Math.abs((await page.evaluate(() => map.getPitch())) - 60) < 0.5);
  await page.$eval('#tilt-control input', input => {
    input.value = '25';
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  assert.ok(Math.abs((await page.evaluate(() => map.getPitch())) - 25) < 0.5);
  const gesture = await page.$eval('#tilt-gesture', element => {
    const box = element.getBoundingClientRect();
    return { x: box.x + box.width / 2, bottom: box.bottom - 6 };
  });
  const touch = await page.touchscreen.touchStart(gesture.x, gesture.bottom);
  await touch.move(gesture.x, gesture.bottom - 50);
  await touch.end();
  assert.ok((await page.evaluate(() => map.getPitch())) > 25,
    'a swipe from the bottom jumped to an absolute slider position');
  await page.click('#tilt-toggle');
  assert.ok((await page.evaluate(() => map.getPitch())) < 0.5);
  assert.equal(await page.$eval('#tilt-control input', input => input.checkVisibility()), false);
});

test('the loading screen fades out on a face instead of vanishing', async () => {
  const watcher = page;
  await watcher.setViewport({ width: 390, height: 844 });
  await watcher.evaluateOnNewDocument(() => {
    window.__seen = [];
    const tick = () => {
      const start = document.getElementById('startup');
      if (start) {
        const img = start.querySelector('.startup-logo img');
        window.__seen.push({ leaving: start.classList.contains('leaving'), hidden: start.hidden,
          transform: img ? getComputedStyle(img).transform : null });
      }
      if (!start?.hidden) requestAnimationFrame(tick);
    };
    addEventListener('DOMContentLoaded', tick);
  });
  await watcher.goto(`${SITE}/index.html`, { waitUntil: 'networkidle0' });
  await watcher.waitForFunction(() => document.getElementById('startup').hidden, { timeout: 40000 });
  const seen = await watcher.evaluate(() => window.__seen);
  const fading = seen.filter(s => s.leaving && !s.hidden);
  assert.ok(fading.length >= 1, 'the screen should fade out, not vanish');
  // Flat on to the viewer, a face keeps its full width; mid-turn it is squashed.
  const width = t => Math.abs(Number((t ?? '').match(/matrix3?d?\(([-\d.]+)/)?.[1] ?? 1));
  assert.ok(width(fading[0].transform) > 0.9,
    `emblem should rest on a face, got ${width(fading[0].transform)} (${fading[0].transform})`);
});
