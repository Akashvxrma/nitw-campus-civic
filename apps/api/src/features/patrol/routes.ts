import { patrolPointSchema } from '@nitw/shared';
import { Hono } from 'hono';
import { validator } from 'hono/validator';
import { requireAuth, requireRole } from '../../shared/auth';
import type { AppEnv } from '../../shared/types';
import { parseInput } from '../../shared/validate';
import { PATROL_ROLES, validatePatrolPoint } from './service';

export const patrolRoutes = new Hono<AppEnv>().post(
  '/api/patrol/validate-point',
  requireAuth,
  requireRole(...PATROL_ROLES),
  validator('json', (value) => parseInput(patrolPointSchema, value)),
  (c) => c.json(validatePatrolPoint(c.req.valid('json').point), 200),
);
