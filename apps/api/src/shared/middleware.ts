import { createMiddleware } from 'hono/factory';
import { cors } from 'hono/cors';
import { UnauthorizedError } from '@nitw/shared';
import { loadConfig } from './config';
import { logger } from './logger';
import type { AppEnv } from './types';

export const requestLogger = createMiddleware<AppEnv>(async (c, next) => {
  const start = Date.now();
  await next();
  logger.info('request', {
    request_id: c.get('requestId'),
    method: c.req.method,
    path: c.req.path,
    status: c.res.status,
    duration_ms: Date.now() - start,
  });
});

/** Workers expose env per request, so validation runs here, before any route. */
export const config = createMiddleware<AppEnv>(async (c, next) => {
  c.set('config', loadConfig(c.env));
  await next();
});

export const corsAllowList = createMiddleware<AppEnv>((c, next) => {
  const allowed = c.get('config').ALLOWED_ORIGINS;
  return cors({
    origin: (origin) => (allowed.includes(origin) ? origin : null),
    exposeHeaders: ['X-Request-Id'],
  })(c, next);
});

/** Guards campus reads until Part 2 adds sessions. */
export const publicRead = createMiddleware<AppEnv>(async (c, next) => {
  if (!c.get('config').PUBLIC_READ_ENABLED) throw new UnauthorizedError('Sign in to view campus data');
  await next();
});
