import { resolveRequestSchema } from '@nitw/shared';
import { Hono } from 'hono';
import { validator } from 'hono/validator';
import { publicRead } from '../../shared/middleware';
import type { AppEnv } from '../../shared/types';
import { parseInput } from '../../shared/validate';
import { getCatalog, resolvePoint } from './service';

export const spatialRoutes = new Hono<AppEnv>()
  .use('/api/spatial/*', publicRead)
  .get('/api/spatial/catalog', async (c) => c.json(await getCatalog(c.get('config').DB), 200))
  .post(
    '/api/spatial/resolve',
    validator('json', (value) => parseInput(resolveRequestSchema, value)),
    (c) => c.json(resolvePoint(c.req.valid('json').point), 200),
  );
