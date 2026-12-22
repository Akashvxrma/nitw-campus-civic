import { bulkAcknowledgeSchema, issueParamSchema, reassignSchema, ticketSchema, triageQuerySchema } from '@nitw/shared';
import { Hono } from 'hono';
import { validator } from 'hono/validator';
import { requireAuth, requireRole } from '../../shared/auth';
import type { AppEnv } from '../../shared/types';
import { parseInput } from '../../shared/validate';
import { deliverAfter } from '../notifications/deliver-after';
import { reassign, updateTicket } from './actions-service';
import { bulkAcknowledge, getQueue } from './service';

// Role first; each service then checks the issue's own zone and category.
const staff = requireRole('RESOLVER', 'MODERATOR_ADMIN');

export const triageRoutes = new Hono<AppEnv>()
  .get('/api/triage', requireAuth, staff, validator('query', (value) => parseInput(triageQuerySchema, value)), async (c) => {
    c.header('Cache-Control', 'private, no-store');
    return c.json(await getQueue(c.get('config'), c.get('user'), c.req.valid('query')), 200);
  })
  .post(
    '/api/triage/bulk-acknowledge',
    requireAuth,
    staff,
    deliverAfter,
    validator('json', (value) => parseInput(bulkAcknowledgeSchema, value)),
    async (c) => c.json(await bulkAcknowledge(c.get('config'), c.get('user'), c.req.valid('json').publicIds), 200),
  )
  .patch(
    '/api/triage/:publicId/ticket',
    requireAuth,
    staff,
    deliverAfter,
    validator('param', (value) => parseInput(issueParamSchema, value)),
    validator('json', (value) => parseInput(ticketSchema, value)),
    async (c) => c.json(await updateTicket(c.get('config'), c.get('user'), c.req.valid('param').publicId, c.req.valid('json')), 200),
  )
  .patch(
    '/api/triage/:publicId/reassign',
    requireAuth,
    staff,
    deliverAfter,
    validator('param', (value) => parseInput(issueParamSchema, value)),
    validator('json', (value) => parseInput(reassignSchema, value)),
    async (c) => c.json(await reassign(c.get('config'), c.get('user'), c.req.valid('param').publicId, c.req.valid('json')), 200),
  );
