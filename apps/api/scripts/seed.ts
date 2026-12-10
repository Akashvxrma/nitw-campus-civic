// pnpm db:seed — fills zones and spatial_assets in the local D1 that `wrangler dev` uses.
import type { D1Database } from '@cloudflare/workers-types';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { getPlatformProxy } from 'wrangler';
import { seedEscalationContacts } from '../src/features/sla/contacts-seed';
import { seedSpatial } from '../src/features/spatial/seed';
import { logger } from '../src/shared/logger';

const hash = createHash('sha256');
for (const file of ['buildings', 'roads', 'amenities', 'boarder']) {
  hash.update(readFileSync(new URL(`../../../vendor/nitw.map/data/raw/${file}.json`, import.meta.url)));
}

const proxy = await getPlatformProxy<{ DB: D1Database }>({
  configPath: fileURLToPath(new URL('../wrangler.jsonc', import.meta.url)),
});
try {
  const written = await seedSpatial(proxy.env.DB, hash.digest('hex'));
  const newContacts = await seedEscalationContacts(proxy.env.DB);
  const stored = await proxy.env.DB.prepare(
    'SELECT (SELECT count(*) FROM zones) AS zones, (SELECT count(*) FROM spatial_assets) AS assets, (SELECT count(*) FROM escalation_contacts) AS contacts',
  ).first();
  logger.info('seed complete', { upserted: written, newContacts, stored });
} finally {
  await proxy.dispose();
}
