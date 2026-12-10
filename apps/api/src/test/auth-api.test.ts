import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { app } from '../app';
import { seedSpatial } from '../features/spatial/seed';
import { loadConfig } from '../shared/config';
import { logger } from '../shared/logger';
import { googleSigner, post, refreshCookie } from './auth-helpers';
import { createTestDb } from './d1';
import { testSecrets } from './env';

vi.spyOn(logger, 'info').mockImplementation(() => {});
vi.spyOn(logger, 'error').mockImplementation(() => {});

let test: Awaited<ReturnType<typeof createTestDb>>;
let sign: Awaited<ReturnType<typeof googleSigner>>;
const env = (extra: Record<string, string> = {}) => ({
  DB: test.db, ENVIRONMENT: 'development', ALLOWED_ORIGINS: 'http://localhost:5173',
  PUBLIC_READ_ENABLED: 'false', ...testSecrets, ...extra,
});
const send = (req: Request, extra?: Record<string, string>) => app.request(req, {}, env(extra));
const google = async (claims: Record<string, unknown>, turnstileToken: string | null = 'human') =>
  send(post('/api/auth/google', { json: { idToken: await sign(claims), turnstileToken: turnstileToken ?? undefined } }));
const login = async (email = 'b21cs001@student.nitw.ac.in', hd = 'student.nitw.ac.in') => {
  const res = await google({ email, hd, name: 'Test Student' });
  return { res, body: (await res.json()) as { accessToken: string; user: { role: string } }, cookie: refreshCookie(res) };
};
const bearer = (token: string) => ({ headers: { Authorization: `Bearer ${token}` } });

beforeAll(async () => {
  test = await createTestDb();
  await seedSpatial(test.db, 'test');
  sign = await googleSigner();
});
afterAll(async () => {
  vi.unstubAllGlobals();
  await test.dispose();
});

describe('POST /api/auth/google', () => {
  it.each([
    ['@student.nitw.ac.in', 'x@student.nitw.ac.in', 'student.nitw.ac.in', 'STUDENT'],
    ['@nitw.ac.in', 'prof@nitw.ac.in', 'nitw.ac.in', 'FACULTY_STAFF'],
  ])('accepts %s', async (_n, email, hd, role) => {
    const { res, body, cookie } = await login(email, hd);
    expect(res.status).toBe(200);
    expect(body.user.role).toBe(role);
    expect(cookie).toMatch(/^[\w-]+\.[0-9a-f]{64}$/);
    const setCookie = res.headers.get('set-cookie') ?? '';
    expect(setCookie).toMatch(/HttpOnly/);
    expect(setCookie).toMatch(/SameSite=Lax/);
    expect(setCookie).toMatch(/Path=\/api\/auth/);
    expect(JSON.stringify(body)).not.toContain(email);
  });

  it.each([
    ['@gmail.com', { email: 'someone@gmail.com' }],
    ['forged hd', { email: 'someone@gmail.com', hd: 'nitw.ac.in' }],
    ['other workspace', { email: 'a@iitb.ac.in', hd: 'iitb.ac.in' }],
    ['unverified email', { email: 'x@nitw.ac.in', hd: 'nitw.ac.in', email_verified: false }],
  ])('rejects %s with 403', async (_n, claims) => {
    expect((await google(claims)).status).toBe(403);
  });

  it('rejects a token for another audience with 401', async () => {
    expect((await google({ email: 'x@nitw.ac.in', hd: 'nitw.ac.in', aud: 'other-client' })).status).toBe(401);
  });

  it.each([['missing', null], ['failed', 'bot']])('rejects a %s Turnstile token with 403', async (_n, token) => {
    expect((await google({ email: 'x@nitw.ac.in', hd: 'nitw.ac.in' }, token)).status).toBe(403);
  });

  it('rejects a cross-site origin', async () => {
    const req = post('/api/auth/google', { json: { idToken: 'x' }, origin: 'https://evil.example' });
    expect((await send(req)).status).toBe(403);
  });
});

describe('PUBLIC_READ_ENABLED=false', () => {
  it('rejects anonymous and invalid tokens, allows a signed-in user', async () => {
    const { body } = await login();
    expect((await app.request('/api/spatial/catalog', {}, env())).status).toBe(401);
    expect((await app.request('/api/spatial/catalog', bearer('nope'), env())).status).toBe(401);
    expect((await app.request('/api/spatial/catalog', bearer(body.accessToken), env())).status).toBe(200);
  });

  it('GET /api/auth/me needs a token', async () => {
    const { body } = await login();
    expect((await app.request('/api/auth/me', {}, env())).status).toBe(401);
    const me = await app.request('/api/auth/me', bearer(body.accessToken), env());
    expect(me.status).toBe(200);
    expect(await me.json()).toMatchObject({ user: { role: 'STUDENT', displayName: 'Test Student' } });
  });
});

describe('refresh rotation', () => {
  it('rotates once; reusing the old token revokes the whole family', async () => {
    const { cookie: first } = await login();
    const rotated = await send(post('/api/auth/refresh', { cookie: first }));
    expect(rotated.status).toBe(200);
    const second = refreshCookie(rotated);
    expect(second).not.toBe(first);

    expect((await send(post('/api/auth/refresh', { cookie: first }))).status).toBe(401);
    expect((await send(post('/api/auth/refresh', { cookie: second }))).status).toBe(401);
    const id = first.split('.')[0];
    const row = await test.db.prepare('SELECT revoked_at FROM auth_sessions WHERE id = ?').bind(id).first();
    expect(row?.revoked_at).not.toBeNull();
  });

  it('logout revokes the session and clears the cookie', async () => {
    const { cookie } = await login();
    const out = await send(post('/api/auth/logout', { cookie }));
    expect(out.status).toBe(200);
    expect(out.headers.get('set-cookie')).toMatch(/nitw_rt=;.*Max-Age=0/);
    expect((await send(post('/api/auth/refresh', { cookie }))).status).toBe(401);
  });

  it('answers 204 without a cookie and 401 for a malformed one', async () => {
    expect((await send(post('/api/auth/refresh'))).status).toBe(204);
    expect((await send(post('/api/auth/refresh', { cookie: 'garbage' }))).status).toBe(401);
  });
});

describe('dev login', () => {
  const devLogin = (extra?: Record<string, string>) => send(post('/api/auth/dev-login', { json: { role: 'RESOLVER' } }), extra);

  it('is 404 unless DEV_AUTH_BYPASS=true in development', async () => {
    expect((await devLogin()).status).toBe(404);
    const res = await devLogin({ DEV_AUTH_BYPASS: 'true' });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ user: { role: 'RESOLVER', assignedZoneIds: ['MHOST'] } });
  });

  it('DEV_AUTH_BYPASS=true outside development fails config validation', async () => {
    expect((await devLogin({ ENVIRONMENT: 'production', DEV_AUTH_BYPASS: 'true' })).status).toBe(500);
    expect(() => loadConfig(env({ ENVIRONMENT: 'staging', DEV_AUTH_BYPASS: 'true' }))).toThrow(/DEV_AUTH_BYPASS/);
    expect(loadConfig(env({ ENVIRONMENT: 'production', ALLOWED_ORIGINS: 'https://civic.nitw.ac.in' })).DEV_AUTH_BYPASS).toBe(false);
  });
});
