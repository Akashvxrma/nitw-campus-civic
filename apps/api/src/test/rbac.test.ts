import type { UserRole } from '@nitw/shared';
import { Hono } from 'hono';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { app } from '../app';
import { optionalAuth, requireRole, requireResolverScope } from '../shared/auth';
import { onError } from '../shared/errors';
import { logger } from '../shared/logger';
import { config } from '../shared/middleware';
import type { AppEnv } from '../shared/types';
import { post } from './auth-helpers';
import { createTestDb } from './d1';
import { testSecrets } from './env';

vi.spyOn(logger, 'info').mockImplementation(() => {});
vi.spyOn(logger, 'error').mockImplementation(() => {});

let test: Awaited<ReturnType<typeof createTestDb>>;
const env = () => ({ DB: test.db, ENVIRONMENT: 'development', ALLOWED_ORIGINS: 'http://localhost:5173', DEV_AUTH_BYPASS: 'true', ...testSecrets });

const guarded = new Hono<AppEnv>()
  .use(config, optionalAuth)
  .get('/fix/mhost/water', requireResolverScope('MHOST', 'WATER_SUPPLY'), (c) => c.json({ ok: true }, 200))
  .get('/fix/acad/water', requireResolverScope('ACAD', 'WATER_SUPPLY'), (c) => c.json({ ok: true }, 200))
  .get('/fix/mhost/wifi', requireResolverScope('MHOST', 'WIFI_NETWORK'), (c) => c.json({ ok: true }, 200))
  .get('/admin', requireRole('MODERATOR_ADMIN'), (c) => c.json({ ok: true }, 200));
guarded.onError(onError);

const tokens: Partial<Record<UserRole, string>> = {};
const status = async (path: string, role?: UserRole) =>
  (await guarded.request(path, role ? { headers: { Authorization: `Bearer ${tokens[role]}` } } : {}, env())).status;

beforeAll(async () => {
  test = await createTestDb();
  for (const role of ['STUDENT', 'RESOLVER', 'MODERATOR_ADMIN'] as const) {
    const res = await app.request(post('/api/auth/dev-login', { json: { role } }), {}, env());
    tokens[role] = ((await res.json()) as { accessToken: string }).accessToken;
  }
});
afterAll(() => test.dispose());

describe('requireResolverScope', () => {
  it('passes a resolver inside the assigned (zone, category)', async () => {
    expect(await status('/fix/mhost/water', 'RESOLVER')).toBe(200);
  });

  it.each(['/fix/acad/water', '/fix/mhost/wifi'])('rejects a resolver outside scope: %s', async (path) => {
    expect(await status(path, 'RESOLVER')).toBe(403);
  });

  it('lets admins bypass scope and blocks citizens', async () => {
    expect(await status('/fix/acad/water', 'MODERATOR_ADMIN')).toBe(200);
    expect(await status('/fix/mhost/water', 'STUDENT')).toBe(403);
    expect(await status('/fix/mhost/water')).toBe(401);
  });
});

describe('requireRole', () => {
  it.each([
    ['MODERATOR_ADMIN', 200],
    ['RESOLVER', 403],
    ['STUDENT', 403],
  ] as const)('%s -> %i', async (role, expected) => {
    expect(await status('/admin', role)).toBe(expected);
  });
});
