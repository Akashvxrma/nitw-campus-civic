import { notificationParamSchema, preferencesSchema } from '@nitw/shared';
import { Hono } from 'hono';
import { validator } from 'hono/validator';
import { requireAuth } from '../../shared/auth';
import type { AppEnv } from '../../shared/types';
import { parseInput } from '../../shared/validate';
import { getInbox, getMyReports, readNotification, updatePreferences } from './service';

export const notificationRoutes = new Hono<AppEnv>()
  .get('/api/notifications', requireAuth, async (c) => {
    c.header('Cache-Control', 'private, no-store');
    return c.json(await getInbox(c.get('config'), c.get('user')), 200);
  })
  .patch(
    '/api/notifications/preferences',
    requireAuth,
    validator('json', (value) => parseInput(preferencesSchema, value)),
    async (c) => c.json(await updatePreferences(c.get('config'), c.get('user'), c.req.valid('json').frequency), 200),
  )
  .patch(
    '/api/notifications/:id/read',
    requireAuth,
    validator('param', (value) => parseInput(notificationParamSchema, value)),
    async (c) => c.json(await readNotification(c.get('config'), c.get('user'), c.req.valid('param').id), 200),
  )
  .get('/api/my-reports', requireAuth, async (c) => {
    c.header('Cache-Control', 'private, no-store');
    return c.json(await getMyReports(c.get('config'), c.get('user')), 200);
  });
