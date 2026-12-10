// pnpm admin:grant-role --email <addr> --role <ROLE> [--zones MHOST,ACAD] [--categories WATER_SUPPLY] [--env production]
// Without --env: the local D1 (key from the local secrets file via wrangler, never printed).
// With --env: the remote D1 of that wrangler env; the escrow key must be in the ESCROW_ENCRYPTION_KEY shell variable.
import type { D1Database } from '@cloudflare/workers-types';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { getPlatformProxy, unstable_readConfig } from 'wrangler';
import { emailHash } from '../src/shared/escrow';
import { logger } from '../src/shared/logger';
import { bootstrapStatements, grantArgsSchema, parseFlags } from './grant-role-sql';
import { inline, recordingD1 } from './sql-render';

const configPath = fileURLToPath(new URL('../wrangler.jsonc', import.meta.url));
const parsed = grantArgsSchema.safeParse(parseFlags(process.argv.slice(2)));
if (!parsed.success) {
  logger.error('invalid arguments', { issues: parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`) });
  process.exit(1);
}
const args = parsed.data;
const isKey = (v: string | undefined): v is string => {
  try {
    return !!v && atob(v).length === 32;
  } catch {
    return false;
  }
};

if (args.env) {
  const key = process.env.ESCROW_ENCRYPTION_KEY;
  if (!isKey(key)) throw new Error('Set ESCROW_ENCRYPTION_KEY (the same value as the Worker secret) in this shell first');
  const database = unstable_readConfig({ config: configPath, env: args.env }, {}).d1_databases[0]?.database_name;
  if (!database) throw new Error(`No D1 database in env.${args.env}`);
  const { db } = recordingD1();
  const statements = bootstrapStatements(db, args, await emailHash(args.email, key), Date.now()) as unknown as { sql: string; params: [] }[];
  const dir = mkdtempSync(join(tmpdir(), 'nitw-grant-'));
  const file = join(dir, 'grant.sql');
  try {
    writeFileSync(file, statements.map((s) => `${inline(s.sql, s.params)};`).join('\n'), { mode: 0o600 });
    const run = spawnSync('pnpm', ['exec', 'wrangler', 'd1', 'execute', database, '--remote', '--env', args.env, '--file', file], { stdio: 'inherit' });
    if (run.status !== 0) throw new Error(`wrangler d1 execute exited ${run.status}`);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
} else {
  const proxy = await getPlatformProxy<{ DB: D1Database; ESCROW_ENCRYPTION_KEY?: string }>({ configPath });
  try {
    const key = proxy.env.ESCROW_ENCRYPTION_KEY;
    if (!isKey(key)) throw new Error('ESCROW_ENCRYPTION_KEY is missing from the local secrets file');
    await proxy.env.DB.batch(bootstrapStatements(proxy.env.DB, args, await emailHash(args.email, key), Date.now()));
  } finally {
    await proxy.dispose();
  }
}
logger.info('role granted', { role: args.assignment.role, target: args.env ?? 'local', zones: args.assignment.assignedZoneIds.length });
