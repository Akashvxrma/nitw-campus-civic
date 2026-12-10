import { contactFlagSchema, contactParamSchema } from '@nitw/shared';
import { Hono } from 'hono';
import { validator } from 'hono/validator';
import { requireAuth } from '../../shared/auth';
import { publicRead } from '../../shared/middleware';
import type { AppEnv } from '../../shared/types';
import { parseInput } from '../../shared/validate';
import { flagContact, getDirectory } from './service';

export const directoryRoutes = new Hono<AppEnv>()
  .get('/api/directory', publicRead, async (c) => c.json(await getDirectory(c.get('config').DB), 200))
  .post(
    '/api/directory/:contactId/flag',
    requireAuth,
    validator('param', (value) => parseInput(contactParamSchema, value)),
    validator('json', (value) => parseInput(contactFlagSchema, value)),
    async (c) => c.json(await flagContact(c.get('config'), c.get('user'), c.req.valid('param').contactId, c.req.valid('json').note), 201),
  );
