import { mapQuerySchema } from '@nitw/shared';
import { Hono } from 'hono';
import { validator } from 'hono/validator';
import { publicRead } from '../../shared/middleware';
import type { AppEnv } from '../../shared/types';
import { parseInput } from '../../shared/validate';
import { getMapIssues } from './service';

export const issueRoutes = new Hono<AppEnv>().get(
  '/api/issues/map',
  publicRead,
  validator('query', (value) => parseInput(mapQuerySchema, value)),
  async (c) => c.json(await getMapIssues(c.get('config').DB, c.req.valid('query')), 200),
);
