import { escalateSchema, issueParamSchema } from '@nitw/shared';
import { Hono } from 'hono';
import { validator } from 'hono/validator';
import { requireAuth } from '../../shared/auth';
import type { AppEnv } from '../../shared/types';
import { parseInput } from '../../shared/validate';
import { escalateManually } from './escalate-service';

export const slaRoutes = new Hono<AppEnv>().post(
  '/api/issues/:publicId/escalate',
  requireAuth,
  validator('param', (value) => parseInput(issueParamSchema, value)),
  validator('json', (value) => parseInput(escalateSchema, value)),
  async (c) => c.json(await escalateManually(c.get('config'), c.get('user'), c.req.valid('param').publicId, c.req.valid('json')), 201),
);
