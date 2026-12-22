/* global self, caches, fetch, URL, setTimeout, clearTimeout */
// Offline shell (NFR-01): network first, cached copy after 4 s or on failure.
// The API is another origin and is never cached here.
const CACHE = 'nitw-civic-__VERSION__';
const PRECACHE = ['__PRECACHE__'];
const TIMEOUT_MS = 4000;

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) => cache.addAll(PRECACHE)).then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((names) =>
        Promise.all(names.filter((n) => n.startsWith('nitw-civic-') && n !== CACHE).map((n) => caches.delete(n))),
      )
      .then(() => self.clients.claim()),
  );
});

/** Whole same-origin files only (the Cache API refuses a 206), and only a real page may replace the shell. */
const cacheable = (request, response) =>
  response.status === 200 &&
  response.type === 'basic' &&
  (request.mode !== 'navigate' || (response.headers.get('Content-Type') ?? '').includes('text/html'));

async function networkFirst(event) {
  const { request } = event;
  const cache = await caches.open(CACHE);
  // Every client route is the same shell.
  const key = request.mode === 'navigate' ? '/' : request;
  const cached = () => cache.match(key, { ignoreVary: true });
  const network = fetch(request);
  // Beside the answer, not before it: a slow or failed write (storage full) must not hold up or lose a good response.
  // Still runs when the cached copy won, so the next visit gets the fresh one.
  event.waitUntil(
    network.then((response) => cacheable(request, response) && cache.put(key, response.clone())).catch(() => undefined),
  );
  let timer;
  const timeout = new Promise((done) => {
    timer = setTimeout(done, TIMEOUT_MS);
  });
  try {
    return (await Promise.race([network, timeout])) ?? (await cached()) ?? (await network);
  } catch (error) {
    const fallback = await cached();
    if (fallback) return fallback;
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return;
  event.respondWith(networkFirst(event));
});
