import { contactParamSchema, contactPatchSchema, spatialOverrideSchema } from '@nitw/shared';
import { Hono } from 'hono';
import { validator } from 'hono/validator';
import { requireAuth, requireRole } from '../../shared/auth';
import type { AppEnv } from '../../shared/types';
import { parseInput } from '../../shared/validate';
import { getSpatialStatus, patchContact, saveOverride } from './service';

const admin = requireRole('MODERATOR_ADMIN');

export const adminSpatialRoutes = new Hono<AppEnv>()
  .get('/api/admin/spatial/status', requireAuth, admin, async (c) => {
    c.header('Cache-Control', 'private, no-store');
    return c.json(await getSpatialStatus(c.get('config').DB), 200);
  })
  .patch(
    '/api/admin/spatial/overrides',
    requireAuth,
    admin,
    validator('json', (value) => parseInput(spatialOverrideSchema, value)),
    async (c) => c.json(await saveOverride(c.get('config'), c.get('user'), c.req.valid('json')), 200),
  )
  .patch(
    '/api/admin/contacts/:contactId',
    requireAuth,
    admin,
    validator('param', (value) => parseInput(contactParamSchema, value)),
    validator('json', (value) => parseInput(contactPatchSchema, value)),
    async (c) => c.json(await patchContact(c.get('config'), c.req.valid('param').contactId, c.req.valid('json')), 200),
  );
