import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createAuthFetch, sessionStore, setSession } from './session';

const user = { id: 'u1', displayName: 'Dev', role: 'STUDENT' as const, assignedZoneIds: [], assignedCategories: [] };
const BASE = 'http://api.test';
const json = (status: number, body: unknown = {}) => new Response(JSON.stringify(body), { status });

beforeEach(() => {
  setSession(null);
  vi.unstubAllGlobals();
});

describe('in-memory token', () => {
  it('is attached as a bearer header and never written to storage', async () => {
    const setItem = vi.fn();
    vi.stubGlobal('localStorage', { setItem });
    vi.stubGlobal('sessionStorage', { setItem });
    setSession({ accessToken: 'tok-1', user });
    const fetchImpl = vi.fn<(input: RequestInfo | URL, init?: RequestInit) => Promise<Response>>(async () => json(200));
    await createAuthFetch(BASE, fetchImpl).authFetch(`${BASE}/api/spatial/catalog`);
    expect(new Headers(fetchImpl.mock.calls[0]?.[1]?.headers).get('Authorization')).toBe('Bearer tok-1');
    expect(setItem).not.toHaveBeenCalled();
  });
});

describe('401 handling', () => {
  it('refreshes once for concurrent 401s, then retries each request once', async () => {
    setSession({ accessToken: 'expired', user });
    let refreshes = 0;
    const fetchImpl = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input).endsWith('/api/auth/refresh')) {
        refreshes += 1;
        expect(init?.credentials).toBe('include');
        return json(200, { accessToken: 'fresh', user });
      }
      return new Headers(init?.headers).get('Authorization') === 'Bearer fresh' ? json(200, { ok: true }) : json(401);
    });
    const { authFetch } = createAuthFetch(BASE, fetchImpl);
    const results = await Promise.all([authFetch(`${BASE}/api/a`), authFetch(`${BASE}/api/b`), authFetch(`${BASE}/api/c`)]);
    expect(results.map((r) => r.status)).toEqual([200, 200, 200]);
    expect(refreshes).toBe(1);
    expect(fetchImpl).toHaveBeenCalledTimes(7); // 3 originals + 1 refresh + 3 retries
    expect(sessionStore.get().token).toBe('fresh');
  });

  it('gives up after a failed refresh and asks for sign-in', async () => {
    setSession({ accessToken: 'expired', user });
    const fetchImpl = vi.fn(async () => json(401));
    const res = await createAuthFetch(BASE, fetchImpl).authFetch(`${BASE}/api/spatial/catalog`);
    expect(res.status).toBe(401);
    expect(fetchImpl).toHaveBeenCalledTimes(2); // original + refresh, no retry loop
    expect(sessionStore.get()).toMatchObject({ token: null, user: null, authRequired: true });
  });

  it('treats a 204 refresh (no cookie) as signed out', async () => {
    const fetchImpl = vi.fn(async (input: RequestInfo | URL) => (String(input).endsWith('/refresh') ? new Response(null, { status: 204 }) : json(401)));
    const { authFetch, refresh } = createAuthFetch(BASE, fetchImpl);
    expect(await refresh()).toBe(false);
    expect((await authFetch(`${BASE}/api/issues/map`)).status).toBe(401);
    expect(sessionStore.get()).toMatchObject({ ready: true, user: null, authRequired: true });
  });

  it('does not refresh on a 401 from an auth endpoint', async () => {
    const fetchImpl = vi.fn(async () => json(401));
    await createAuthFetch(BASE, fetchImpl).authFetch(`${BASE}/api/auth/google`, { method: 'POST' });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(sessionStore.get().authRequired).toBe(false);
  });
});
