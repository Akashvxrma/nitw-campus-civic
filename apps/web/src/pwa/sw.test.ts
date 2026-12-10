import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import source from './sw.js?raw';

type Handler = (event: { request: unknown; respondWith: (r: Promise<unknown>) => void }) => void;
const request = { method: 'GET', mode: 'no-cors', url: 'https://app.test/nitw/style.json' };

/** Runs the worker source against fakes and returns what it answers a GET with. */
function respond(network: Promise<unknown>, cached: unknown) {
  const handlers: Record<string, Handler> = {};
  const self = { location: { origin: 'https://app.test' }, addEventListener: (type: string, h: Handler) => (handlers[type] = h) };
  const caches = { open: async () => ({ match: async () => cached, put: async () => {} }) };
  new Function('self', 'caches', 'fetch', source)(self, caches, () => network);
  let answer: Promise<unknown> = Promise.resolve('not handled');
  handlers.fetch?.({ request, respondWith: (r) => (answer = r) });
  return answer;
}

const fresh = { ok: true, clone: () => 'copy' };

beforeEach(() => vi.useFakeTimers());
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
});
