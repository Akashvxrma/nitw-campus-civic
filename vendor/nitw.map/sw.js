// Keeps a copy of the map so it opens without a network. tools/package.py fills in VERSION and SHELL.
importScripts('js/sw-routes.js');

const VERSION = 'dev';
const SHELL = [];
const CACHE = `nitw-map-${VERSION}`;
const SLOW_MS = 4000;

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE)
    .then(cache => Promise.allSettled(SHELL.map(path => cache.add(path))))
    .then(() => self.skipWaiting()));
});

self.addEventListener('activate', event => {
  event.waitUntil(caches.keys()
    .then(names => Promise.all(names.filter(name => name !== CACHE).map(name => caches.delete(name))))
    .then(() => self.clients.claim()));
});

// Page links carry a route in the query; they are all the same page, so one copy is kept.
const keyOf = request => request.mode === 'navigate' ? new URL(request.url).pathname : request;

async function keep(request, response) {
  if (response.ok) (await caches.open(CACHE)).put(keyOf(request), response.clone());
  return response;
}

async function fixed(request) {
  return await caches.match(request) ?? keep(request, await fetch(request));
}

// A slow network should not hold the map up when a copy is already here.
async function fresh(request) {
  const saved = await caches.match(keyOf(request));
  const live = fetch(request).then(response => keep(request, response));
  if (!saved) return live;
  live.catch(() => {});
  const late = new Promise(resolve => setTimeout(() => resolve(saved), SLOW_MS));
  return Promise.race([live.catch(() => saved), late]);
}

self.addEventListener('fetch', event => {
  const how = strategyFor(event.request.method, event.request.url, self.location.origin);
  if (how === 'fixed') event.respondWith(fixed(event.request));
  else if (how === 'fresh') event.respondWith(fresh(event.request));
});
