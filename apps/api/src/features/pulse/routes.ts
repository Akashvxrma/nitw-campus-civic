import { pulseQuerySchema } from '@nitw/shared';
import { Hono } from 'hono';
import { validator } from 'hono/validator';
import { publicRead } from '../../shared/middleware';
import type { AppEnv } from '../../shared/types';
import { parseInput } from '../../shared/validate';
import { getPulse } from './service';

export const pulseRoutes = new Hono<AppEnv>().get(
  '/api/pulse',
  publicRead,
  validator('query', (value) => parseInput(pulseQuerySchema, value)),
  async (c) => c.json(await getPulse(c.get('config').DB, c.req.valid('query')), 200),
);
