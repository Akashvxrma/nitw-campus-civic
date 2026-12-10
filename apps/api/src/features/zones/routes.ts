import { blockParamSchema, slugAnchor, zoneParamSchema } from '@nitw/shared';
import { Hono } from 'hono';
import { validator } from 'hono/validator';
import { publicRead } from '../../shared/middleware';
import type { AppEnv } from '../../shared/types';
import { parseInput } from '../../shared/validate';
import { getBlockProfile, getZoneProfile, getZones } from './service';

export const zoneRoutes = new Hono<AppEnv>()
  .get('/api/zones', publicRead, async (c) => c.json(await getZones(c.get('config').DB), 200))
  .get('/api/zones/:zoneId', publicRead, validator('param', (value) => parseInput(zoneParamSchema, value)), async (c) =>
    c.json(await getZoneProfile(c.get('config').DB, c.req.valid('param').zoneId), 200),
  )
  .get('/api/blocks/:anchorId', publicRead, validator('param', (value) => parseInput(blockParamSchema, value)), async (c) =>
    c.json(await getBlockProfile(c.get('config').DB, slugAnchor(c.req.valid('param').anchorId)), 200),
  );
