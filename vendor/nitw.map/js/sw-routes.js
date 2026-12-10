// Which requests the service worker answers, and how. Loaded by sw.js with importScripts, and by the tests.
// 'fixed': never changes, cache first. 'fresh': network first, the cached copy when offline. 'skip': not ours.
const SKIP = ['/survey/', '/events/', '/event/', '/api/', '/admin/'];

globalThis.strategyFor = (method, url, origin) => {
  const { origin: host, pathname } = new URL(url);
  if (method !== 'GET' || host !== origin) return 'skip';
  if (pathname === '/sw.js' || SKIP.some(prefix => pathname.startsWith(prefix))) return 'skip';
  if (pathname.startsWith('/vendor/') || pathname.startsWith('/font/')) return 'fixed';
  return 'fresh';
};
