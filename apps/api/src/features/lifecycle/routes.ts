import { issueParamSchema, statusChangeSchema, verifySchema } from '@nitw/shared';
import { Hono } from 'hono';
import { validator } from 'hono/validator';
import { requireAuth, requireRole } from '../../shared/auth';
import { rateLimit } from '../../shared/rate-limit';
import type { AppEnv } from '../../shared/types';
import { parseInput } from '../../shared/validate';
import { deliverAfter } from '../notifications/deliver-after';
import { changeStatus } from './status-service';
import { verifyFix } from './verify-service';

// One vote per cycle is enforced in the database; this only blunts scripted hammering.
const verifyLimit = rateLimit('verify', { limit: 60, windowS: 3600 }, (c) => c.get('user')!.id);

export const lifecycleRoutes = new Hono<AppEnv>()
  .patch(
    '/api/issues/:publicId/status',
    requireAuth,
    // Early refusal for citizens; the service then checks the issue's own zone and category (requireResolverScope rule).
    requireRole('RESOLVER', 'MODERATOR_ADMIN'),
    deliverAfter,
    validator('param', (value) => parseInput(issueParamSchema, value)),
    validator('json', (value) => parseInput(statusChangeSchema, value)),
    async (c) => {
      const result = await changeStatus(c.get('config'), c.get('user'), c.req.valid('param').publicId, c.req.valid('json'));
      return c.json(result, result.overrideRequested ? 202 : 200);
    },
  )
  .post(
    '/api/issues/:publicId/verify',
    requireAuth,
    verifyLimit,
    deliverAfter,
    validator('param', (value) => parseInput(issueParamSchema, value)),
    validator('json', (value) => parseInput(verifySchema, value)),
    async (c) => c.json(await verifyFix(c.get('config'), c.get('user'), c.req.valid('param').publicId, c.req.valid('json')), 201),
  );
