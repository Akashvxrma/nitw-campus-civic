import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import source from './sw.js?raw';

type Handler = (event: { request: unknown; respondWith: (r: Promise<unknown>) => void; waitUntil: (r: Promise<unknown>) => void }) => void;
const request = { method: 'GET', mode: 'no-cors', url: 'https://app.test/nitw/style.json' };

/** Runs the worker source against fakes and returns what it answers a GET with. */
function respond(network: Promise<unknown>, cached: unknown, put = vi.fn(async () => {}), req: unknown = request) {
  const handlers: Record<string, Handler> = {};
  const self = { location: { origin: 'https://app.test' }, addEventListener: (type: string, h: Handler) => (handlers[type] = h) };
  const caches = { open: async () => ({ match: async () => cached, put }) };
  new Function('self', 'caches', 'fetch', source)(self, caches, () => network);
  let answer: Promise<unknown> = Promise.resolve('not handled');
  handlers.fetch?.({ request: req, respondWith: (r) => (answer = r), waitUntil: (r) => void background.push(r) });
  return answer;
}

const background: Promise<unknown>[] = [];
const reply = (patch: object = {}) => ({ status: 200, type: 'basic', headers: new Headers(), clone: () => 'copy', ...patch });
const fresh = reply();

beforeEach(() => {
  vi.useFakeTimers();
  background.length = 0;
});
afterEach(() => vi.useRealTimers());

describe('service worker fetch', () => {
  it('prefers the network', async () => {
    await expect(respond(Promise.resolve(fresh), 'stale')).resolves.toBe(fresh);
  });

  it('serves the cached copy only after 4 s of silence', async () => {
    let settled: unknown = 'pending';
    void respond(new Promise(() => {}), 'stale').then((value) => (settled = value));
    await vi.advanceTimersByTimeAsync(3999);
    expect(settled).toBe('pending');
    await vi.advanceTimersByTimeAsync(1);
    expect(settled).toBe('stale');
  });

  it('serves the cached copy as soon as the network fails', async () => {
    await expect(respond(Promise.reject(new Error('offline')), 'stale')).resolves.toBe('stale');
  });

  it('keeps waiting on a slow network when nothing is cached', async () => {
    const slow = new Promise((resolve) => setTimeout(() => resolve(fresh), 9000));
    const answer = respond(slow, undefined);
    await vi.advanceTimersByTimeAsync(9000);
    await expect(answer).resolves.toBe(fresh);
  });

  it('leaves no timer behind once it has answered', async () => {
    await respond(Promise.resolve(fresh), 'stale');
    await respond(Promise.reject(new Error('offline')), 'stale');
    expect(vi.getTimerCount()).toBe(0);
  });

  it('returns a good response while the cache write is slow, and when it fails', async () => {
    await expect(respond(Promise.resolve(fresh), undefined, vi.fn(() => new Promise<void>(() => {})))).resolves.toBe(fresh);
    background.length = 0;
    await expect(respond(Promise.resolve(fresh), undefined, vi.fn(() => Promise.reject(new Error('QuotaExceededError'))))).resolves.toBe(fresh);
    await expect(Promise.all(background)).resolves.toBeDefined(); // no unhandled rejection
  });

  it('still refreshes the cache when the network answers after the cached copy was served', async () => {
    const put = vi.fn(async () => {});
    const late = new Promise((resolve) => setTimeout(() => resolve(fresh), 6000));
    const answer = respond(late, 'stale', put);
    await vi.advanceTimersByTimeAsync(4000);
    await expect(answer).resolves.toBe('stale');
    expect(put).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(2000);
    expect(put).toHaveBeenCalledWith(request, 'copy');
  });

  it.each([
    ['a partial response', reply({ status: 206 }), request],
    ['an error page', reply({ status: 500 }), request],
    ['an opaque response', reply({ type: 'opaque' }), request],
    ['a non-HTML page load', reply({ headers: new Headers({ 'Content-Type': 'application/json' }) }), { ...request, mode: 'navigate' }],
  ])('never caches %s', async (_name, response, req) => {
    const put = vi.fn(async () => {});
    await expect(respond(Promise.resolve(response), undefined, put, req)).resolves.toBe(response);
    await Promise.all(background);
    expect(put).not.toHaveBeenCalled();
  });

  it('stores any HTML page load as the shell', async () => {
    const put = vi.fn(async () => {});
    const page = reply({ headers: new Headers({ 'Content-Type': 'text/html; charset=utf-8' }) });
    await respond(Promise.resolve(page), undefined, put, { ...request, mode: 'navigate', url: 'https://app.test/report' });
    await Promise.all(background);
    expect(put).toHaveBeenCalledWith('/', 'copy');
  });
});
