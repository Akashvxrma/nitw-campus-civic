import { roleAssignmentSchema, userParamSchema, userSearchSchema } from '@nitw/shared';
import { Hono } from 'hono';
import { validator } from 'hono/validator';
import { requireAuth, requireRole } from '../../shared/auth';
import type { AppEnv } from '../../shared/types';
import { parseInput } from '../../shared/validate';
import { assignRole, searchUsers } from './service';

const admin = requireRole('MODERATOR_ADMIN');

export const adminUserRoutes = new Hono<AppEnv>()
  .get('/api/admin/users', requireAuth, admin, validator('query', (value) => parseInput(userSearchSchema, value)), async (c) => {
    c.header('Cache-Control', 'private, no-store');
    return c.json(await searchUsers(c.get('config'), c.req.valid('query').q), 200);
  })
  .patch(
    '/api/admin/users/:id/role',
    requireAuth,
    admin,
    validator('param', (value) => parseInput(userParamSchema, value)),
    validator('json', (value) => parseInput(roleAssignmentSchema, value)),
    async (c) => c.json(await assignRole(c.get('config'), c.get('user'), c.req.valid('param').id, c.req.valid('json')), 200),
  );
