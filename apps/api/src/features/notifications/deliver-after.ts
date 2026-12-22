// Route middleware: sends what a successful write queued, without making the caller wait for it.
import { createMiddleware } from 'hono/factory';
import type { AppEnv } from '../../shared/types';
import { deliverPending } from './delivery';

/** Runs after the response is built. deliverPending never throws; a failed send is released for the cron to retry (audit R14: a Worker killed mid-send is not). */
export const deliverAfter = createMiddleware<AppEnv>(async (c, next) => {
  await next();
  if (c.res.ok) c.executionCtx.waitUntil(deliverPending(c.get('config')));
});
