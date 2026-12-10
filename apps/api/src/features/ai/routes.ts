import { analyzeMediaSchema } from '@nitw/shared';
import { Hono } from 'hono';
import { validator } from 'hono/validator';
import { requireAuth } from '../../shared/auth';
import type { AppEnv } from '../../shared/types';
import { parseInput } from '../../shared/validate';
import { analyzeMedia } from './service';

export const aiRoutes = new Hono<AppEnv>().post(
  '/api/ai/analyze-media',
  requireAuth,
  validator('json', (value) => parseInput(analyzeMediaSchema, value)),
  async (c) => c.json(await analyzeMedia(c.get('config'), c.get('user'), c.req.valid('json').storageKeys), 200),
);
