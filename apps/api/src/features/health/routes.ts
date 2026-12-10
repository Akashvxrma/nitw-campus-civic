import { Hono } from 'hono';
import type { HealthResponse, ReadyResponse } from '@nitw/shared';
import type { AppEnv } from '../../shared/types';
import { checkReadiness } from './service';

export const healthRoutes = new Hono<AppEnv>()
  .get('/health', (c) => c.json({ status: 'ok' } as const satisfies HealthResponse, 200))
  .get('/ready', async (c) => {
    await checkReadiness(c.get('config').DB);
    return c.json({ status: 'ready' } as const satisfies ReadyResponse, 200);
  });
