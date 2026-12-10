// pnpm db:seed — fills zones, spatial_assets and escalation contacts in the local D1 that `wrangler dev` uses.
// `--sql <file>` writes the same seed as idempotent SQL instead (pnpm db:seed:remote applies it to a remote D1).
import type { D1Database } from '@cloudflare/workers-types';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { getPlatformProxy } from 'wrangler';
import { seedEscalationContacts } from '../src/features/sla/contacts-seed';
import { seedSpatial } from '../src/features/spatial/seed';
import { logger } from '../src/shared/logger';
import { renderSeedSql } from './seed-sql';

const hash = createHash('sha256');
for (const file of ['buildings', 'roads', 'amenities', 'boarder']) {
  hash.update(readFileSync(new URL(`../../../vendor/nitw.map/data/raw/${file}.json`, import.meta.url)));
}
const sourceSha = hash.digest('hex');

const sqlFlag = process.argv.indexOf('--sql');
if (sqlFlag !== -1) {
  const out = process.argv[sqlFlag + 1];
  if (!out) throw new Error('Usage: seed.ts --sql <output.sql>');
  mkdirSync(dirname(out), { recursive: true });
  const sql = await renderSeedSql(sourceSha, new Date());
  writeFileSync(out, sql);
  logger.info('seed sql written', { file: out, statements: sql.split(';\n').length - 1 });
} else {
  const proxy = await getPlatformProxy<{ DB: D1Database }>({
    configPath: fileURLToPath(new URL('../wrangler.jsonc', import.meta.url)),
  });
  try {
    const written = await seedSpatial(proxy.env.DB, sourceSha);
    const newContacts = await seedEscalationContacts(proxy.env.DB);
    const stored = await proxy.env.DB.prepare(
      'SELECT (SELECT count(*) FROM zones) AS zones, (SELECT count(*) FROM spatial_assets) AS assets, (SELECT count(*) FROM escalation_contacts) AS contacts',
    ).first();
    logger.info('seed complete', { upserted: written, newContacts, stored });
  } finally {
    await proxy.dispose();
  }
}
