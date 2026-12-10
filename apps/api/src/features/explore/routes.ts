import { exploreQuestionSchema } from '@nitw/shared';
import { Hono } from 'hono';
import { validator } from 'hono/validator';
import { publicRead } from '../../shared/middleware';
import { rateLimit } from '../../shared/rate-limit';
import type { AppEnv } from '../../shared/types';
import { parseInput } from '../../shared/validate';
import { askCampus } from './service';

// Each question may cost a model call, so it is limited per person (or per address when signed out).
const askLimit = rateLimit('explore', { limit: 20, windowS: 600 }, (c) => c.get('user')?.id ?? c.req.header('CF-Connecting-IP') ?? 'unknown');

export const exploreRoutes = new Hono<AppEnv>().post(
  '/api/explore/ask',
  publicRead,
  askLimit,
  validator('json', (value) => parseInput(exploreQuestionSchema, value)),
  async (c) => c.json(await askCampus(c.get('config'), c.req.valid('json').question), 200),
);
