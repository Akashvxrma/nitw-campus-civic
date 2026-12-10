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
  // Tracking resumes on load only once permission has been granted before.
  await browser.defaultBrowserContext().overridePermissions(`${SITE}`, ['geolocation']);
  page = await browser.newPage();
  await page.evaluateOnNewDocument(() => { try { localStorage.setItem('nitw-map:tour', 'seen'); } catch {} });
  await page.setViewport({ width: 1200, height: 900 });

  await page.evaluateOnNewDocument(() => {
    Object.defineProperty(navigator, 'geolocation', {
      configurable: true,
      value: {
        watchPosition(success) {
          window.__emit = (lng, lat, accuracy = 5) =>
            success({ coords: { longitude: lng, latitude: lat, accuracy } });
          return 1;
        },
        clearWatch() { window.__emit = null; }
      }
    });
  });

  await page.goto(`${SITE}/index.html`, { waitUntil: 'networkidle0' });
  await new Promise(r => setTimeout(r, 5000));
});

after(async () => {
  await browser?.close();
  server?.kill();
});

const settle = (ms = 800) => new Promise(r => setTimeout(r, ms));
const info = () => page.$eval('#route-info', e => e.textContent);

test('a visitor who already allowed location is tracked from startup', async () => {
  await page.evaluate(() => window.__emit(79.5315, 17.9838));
  await settle();

  assert.equal((await page.$$('.pin-me')).length, 1, 'no position marker');
  assert.equal(await page.$eval('#route-from', e => e.value), 'My location');
  assert.equal(await page.$eval('#route-locate', e => e.getAttribute('aria-pressed')), 'true');
});

test('a route runs from the live position to a typed destination', async () => {
  await page.$eval('#route-to', (e, v) => { e.value = v; }, 'Mega Hostel');
  await page.$eval('#route-to', e => e.dispatchEvent(new Event('input')));
  await settle();
  await page.$eval('#route-results button', el => el.click());
  await settle(1000);

  assert.ok(await page.evaluate(() => !!window.navigation.state.route), 'no route computed');
  assert.match(await page.$eval('#result-distance', e => e.textContent), /\d+ m · \d+ min/);
});

test('straying far from the line triggers a recalculation', async () => {
  const before = await page.$eval('#result-distance', e => e.textContent);
  const drifted = await page.evaluate(() => {
    const route = window.navigation.state.route.coordinates;
    const mid = route[Math.floor(route.length / 2)];
    return [mid[0] + 0.0025, mid[1] + 0.0025];
  });

  await page.evaluate(([lng, lat]) => window.__emit(lng, lat), drifted);
  await settle(1200);

  assert.notEqual(await page.$eval('#result-distance', e => e.textContent), before,
    'route did not change after straying off it');
});

test('a poor accuracy fix is not treated as off route', async () => {
  await page.evaluate(() => {
    const route = window.navigation.state.route.coordinates;
    const mid = route[Math.floor(route.length / 2)];
    window.__emit(mid[0] + 0.004, mid[1] + 0.004, 120);
  });
  await settle(1000);
  assert.doesNotMatch(await info(), /Off route/i);
});

test('locate recentres first, and a second press stops tracking', async () => {
  await page.$eval('#route-locate', button => button.click());
  await settle(500);
  assert.equal((await page.$$('.pin-me')).length, 1, 'the first press follows you');
  await page.$eval('#route-locate', button => button.click());
  await settle(500);
  assert.equal((await page.$$('.pin-me')).length, 0, 'the second press stops');
});
