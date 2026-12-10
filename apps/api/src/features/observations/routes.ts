import { issueParamSchema, observeSchema } from '@nitw/shared';
import { Hono } from 'hono';
import { validator } from 'hono/validator';
import { requireAuth } from '../../shared/auth';
import type { AppEnv } from '../../shared/types';
import { parseInput } from '../../shared/validate';
import { observeIssue } from './service';

export const observationRoutes = new Hono<AppEnv>().post(
  '/api/issues/:publicId/observe',
  requireAuth,
  validator('param', (value) => parseInput(issueParamSchema, value)),
  validator('json', (value) => parseInput(observeSchema, value)),
  async (c) =>
    c.json(await observeIssue(c.get('config'), c.get('user'), c.req.valid('param').publicId, c.req.valid('json'), c.req.header('CF-Connecting-IP')), 201),
);
