import { afterEach, describe, expect, it, vi } from 'vitest';
import { Hono } from 'hono';
import { requestId } from 'hono/request-id';
import {
  AppError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
  UnauthorizedError,
  ValidationError,
  errorResponseSchema,
} from '@nitw/shared';
import { app } from './app';
import { onError } from './shared/errors';
import { logger } from './shared/logger';
import { testSecrets } from './test/env';
import type { AppEnv } from './shared/types';

vi.spyOn(logger, 'info').mockImplementation(() => {});
const logged = vi.spyOn(logger, 'error').mockImplementation(() => {});
afterEach(() => logged.mockClear());

const brokenDb = {
  prepare: () => {
    throw new Error('d1 is down');
  },
};
const env = { DB: brokenDb, ENVIRONMENT: 'development', ALLOWED_ORIGINS: 'http://localhost:5173', ...testSecrets };

async function errorOf(res: Response) {
  return errorResponseSchema.parse(await res.json()).error;
}

describe('AppError mapping', () => {
  it.each([
    [new UnauthorizedError(), 401, 'UNAUTHORIZED'],
    [new ForbiddenError(), 403, 'FORBIDDEN'],
    [new NotFoundError(), 404, 'NOT_FOUND'],
    [new ConflictError(), 409, 'CONFLICT'],
    [new ValidationError(), 422, 'VALIDATION_ERROR'],
    [new AppError('boom'), 500, 'INTERNAL_ERROR'],
    [new Error('secret detail'), 500, 'INTERNAL_ERROR'],
  ])('maps %s to %i', async (error, status, code) => {
    const t = new Hono<AppEnv>();
    t.use(requestId());
    t.onError(onError);
    t.get('/', () => {
      throw error;
    });
    const res = await t.request('/');
    expect(res.status).toBe(status);
    const body = await errorOf(res);
    expect(body.code).toBe(code);
    expect(body.message).not.toContain('secret');
  });
});

describe('app', () => {
  it('answers /health with security headers and a request id', async () => {
    const res = await app.request('/health', {}, env);
    expect(res.status).toBe(200);
    expect(res.headers.get('x-request-id')).toBeTruthy();
    expect(res.headers.get('x-content-type-options')).toBe('nosniff');
  });

  it('allows only listed origins', async () => {
    const ok = await app.request('/health', { headers: { Origin: 'http://localhost:5173' } }, env);
    const bad = await app.request('/health', { headers: { Origin: 'https://evil.example' } }, env);
    expect(ok.headers.get('access-control-allow-origin')).toBe('http://localhost:5173');
    expect(ok.headers.get('access-control-allow-credentials')).toBe('true');
    expect(bad.headers.get('access-control-allow-origin')).toBeNull();
  });

  it('returns 503 from /ready without leaking the cause', async () => {
    const res = await app.request('/ready', {}, env);
    expect(res.status).toBe(503);
    expect((await errorOf(res)).message).toBe('Database unavailable');
  });

  it('returns the error envelope for unknown routes', async () => {
    const res = await app.request('/nope', {}, env);
    expect(res.status).toBe(404);
    expect((await errorOf(res)).code).toBe('NOT_FOUND');
  });

  it.each([
    ['wildcard origin', { ...env, ALLOWED_ORIGINS: '*' }],
    ['missing origins', { ...env, ALLOWED_ORIGINS: undefined }],
    ['missing D1', { ...env, DB: undefined }],
    ['missing JWT secret', { ...env, JWT_SECRET: undefined }],
    ['short escrow key', { ...env, ESCROW_ENCRYPTION_KEY: btoa('too short') }],
    ['DEV_AUTH_BYPASS outside development', { ...env, ENVIRONMENT: 'production', DEV_AUTH_BYPASS: 'true' }],
  ])('fails fast on %s', async (_name, badEnv) => {
    const res = await app.request('/health', {}, badEnv);
    expect(res.status).toBe(500);
    expect(logged.mock.calls[0]?.[0]).toMatch(/^Invalid environment/);
  });
});
