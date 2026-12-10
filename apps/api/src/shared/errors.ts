import type { Context } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { AppError, NotFoundError, type ErrorResponse } from '@nitw/shared';
import { logger } from './logger';
import type { AppEnv } from './types';

function envelope(c: Context<AppEnv>, code: string, message: string, details?: unknown): ErrorResponse {
  return { error: { code, message, request_id: c.get('requestId'), details } };
}

export function onError(err: Error, c: Context<AppEnv>) {
  const known = err instanceof AppError || err instanceof HTTPException;
  const status = known ? err.status : 500;
  logger.error(err.message, {
    request_id: c.get('requestId'),
    path: c.req.path,
    status,
    error: err.name,
    stack: status >= 500 ? err.stack : undefined,
  });
  if (err instanceof AppError) return c.json(envelope(c, err.code, err.message, err.details), err.status);
  if (err instanceof HTTPException) return c.json(envelope(c, 'HTTP_ERROR', err.message), err.status);
  return c.json(envelope(c, 'INTERNAL_ERROR', 'Something went wrong'), 500);
}

export function onNotFound(c: Context<AppEnv>) {
  return onError(new NotFoundError('Route not found'), c);
}
