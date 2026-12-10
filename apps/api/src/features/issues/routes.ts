import { createIssueSchema, mapQuerySchema } from '@nitw/shared';
import { Hono } from 'hono';
import { validator } from 'hono/validator';
import { requireAuth } from '../../shared/auth';
import { publicRead } from '../../shared/middleware';
import type { AppEnv } from '../../shared/types';
import { parseInput } from '../../shared/validate';
import { createIssue } from './create-service';
import { getMapIssues } from './service';

export const issueRoutes = new Hono<AppEnv>()
  .get(
    '/api/issues/map',
    publicRead,
    validator('query', (value) => parseInput(mapQuerySchema, value)),
    async (c) => c.json(await getMapIssues(c.get('config').DB, c.req.valid('query')), 200),
  )
  .post(
    '/api/issues',
    requireAuth,
    validator('json', (value) => parseInput(createIssueSchema, value)),
    async (c) => c.json(await createIssue(c.get('config'), c.get('user'), c.req.valid('json'), c.req.header('CF-Connecting-IP')), 201),
  );
