/* global self, caches, fetch, URL, setTimeout */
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

async function networkFirst(request) {
  const cache = await caches.open(CACHE);
  // Every client route is the same shell.
  const key = request.mode === 'navigate' ? '/' : request;
  const cached = () => cache.match(key, { ignoreVary: true });
  const network = fetch(request).then(async (response) => {
    if (response.ok) await cache.put(key, response.clone());
    return response;
  });
  const timeout = new Promise((done) => setTimeout(done, TIMEOUT_MS));
  try {
    return (await Promise.race([network, timeout])) ?? (await cached()) ?? (await network);
  } catch (error) {
    const fallback = await cached();
    if (fallback) return fallback;
    throw error;
  }
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return;
  event.respondWith(networkFirst(request));
});
