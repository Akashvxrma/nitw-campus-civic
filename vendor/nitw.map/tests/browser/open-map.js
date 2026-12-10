// With request interception on, Chromium now and then never finishes one of the map's own data
// requests (seen on main too, never without interception), so a stalled load is retried.
// Parallel runs (several checkouts on one machine) each pick their own port.
export const PORT = process.env.TEST_PORT ?? '8765';
export const SITE = `http://localhost:${PORT}`;

// The CI machine renders in software and shares its CPU, so it gets longer and one more try.
const WAIT = process.env.CI ? 45000 : 20000;
export const TRIES = process.env.CI ? 4 : 3;

export async function openMap(page, url = `${SITE}/index.html`,
  ready = () => window.ui && document.getElementById('startup').hidden) {
  for (let attempt = 1; ; attempt++) {
    await page.goto(url, { waitUntil: 'domcontentloaded' });
    const started = await page.waitForFunction(ready, { timeout: WAIT }).then(() => true, () => false);
    if (started) return;
    if (attempt === TRIES) throw new Error(`the map did not start after ${TRIES} loads`);
  }
}
