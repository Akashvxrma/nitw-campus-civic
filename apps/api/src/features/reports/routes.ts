import { topicParamSchema } from '@nitw/shared';
import { Hono } from 'hono';
import { validator } from 'hono/validator';
import { publicRead } from '../../shared/middleware';
import { rateLimit } from '../../shared/rate-limit';
import type { AppEnv } from '../../shared/types';
import { parseInput } from '../../shared/validate';
import { exportCsv, getTopicReport } from './service';

// Per IP and generous: an export reads the whole topic, and the campus shares a few NAT addresses.
const exportLimit = rateLimit('export', { limit: 100, windowS: 600 }, (c) => c.req.header('CF-Connecting-IP') ?? 'local');

export const reportRoutes = new Hono<AppEnv>()
  .get('/api/reports/:topic', publicRead, validator('param', (value) => parseInput(topicParamSchema, value)), async (c) =>
    c.json(await getTopicReport(c.get('config').DB, c.req.valid('param').topic), 200),
  )
  .get('/api/reports/:topic/export.csv', publicRead, exportLimit, validator('param', (value) => parseInput(topicParamSchema, value)), (c) => {
    const { topic } = c.req.valid('param');
    c.header('Content-Type', 'text/csv; charset=utf-8');
    c.header('Content-Disposition', `attachment; filename="nitw-${topic}-${new Date().toISOString().slice(0, 10)}.csv"`);
    c.header('Cache-Control', 'no-store');
    return c.body(exportCsv(c.get('config').DB, topic), 200);
  });
