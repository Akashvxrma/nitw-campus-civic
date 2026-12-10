// Blocker 4: the remote seed is plain SQL; applying it twice leaves the same rows.
import type { D1Database } from '@cloudflare/workers-types';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { renderSeedSql } from '../../scripts/seed-sql';
import { inline, sqlLiteral } from '../../scripts/sql-render';
import { createTestDb } from './d1';

let test: Awaited<ReturnType<typeof createTestDb>>;
beforeAll(async () => (test = await createTestDb()));
afterAll(() => test.dispose());

const NOW = new Date('2026-12-01T00:00:00Z');
const counts = (db: D1Database) =>
  db.prepare('SELECT (SELECT count(*) FROM zones) AS zones, (SELECT count(*) FROM spatial_assets) AS assets, (SELECT count(*) FROM escalation_contacts) AS contacts').first();
const apply = async (db: D1Database, sql: string) => {
  const body = sql.split('\n').filter((line) => !line.startsWith('--')).join('\n');
  const statements = body.split(';\n').filter((s) => s.trim()).map((s) => db.prepare(s));
  // Batched: one round trip per statement overran the 5 s test timeout on busy runners.
  for (let i = 0; i < statements.length; i += 50) await db.batch(statements.slice(i, i + 50));
};

describe('seed.ts --sql', () => {
  it('renders literals safely and refuses a placeholder mismatch', () => {
    expect(sqlLiteral("O'Brien")).toBe("'O''Brien'");
    expect(sqlLiteral(null)).toBe('NULL');
    expect(sqlLiteral(true)).toBe('1');
    expect(() => inline('SELECT ?, ?', [1])).toThrow(/Expected 2/);
    expect(() => sqlLiteral(Number.NaN)).toThrow();
  });

  it('is deterministic for a given source and clock', async () => {
    expect(await renderSeedSql('sha', NOW)).toBe(await renderSeedSql('sha', NOW));
  });

  it('seeds 7 + CAMP zones, assets and contacts, and a second apply changes nothing', async () => {
    const sql = await renderSeedSql('sha', NOW);
    expect(sql).not.toMatch(/^\s*(DELETE|DROP)/im);
    await apply(test.db, sql);
    const first = await counts(test.db);
    expect(first).toMatchObject({ zones: 8 });
    expect((first as { assets: number }).assets).toBeGreaterThan(100);
    expect((first as { contacts: number }).contacts).toBeGreaterThan(20);
    await test.db.prepare("UPDATE escalation_contacts SET email = 'real@nitw.ac.in', verified_at = 1 WHERE id = 'seed:4:*:*'").run();
    await apply(test.db, sql);
    expect(await counts(test.db)).toEqual(first);
    expect(await test.db.prepare("SELECT email FROM escalation_contacts WHERE id = 'seed:4:*:*'").first('email')).toBe('real@nitw.ac.in');
  });

  it('keeps names saved in /admin/spatial on a re-seed', async () => {
    const anchor = await test.db.prepare("SELECT osm_anchor FROM spatial_assets WHERE asset_type = 'BUILDING' LIMIT 1").first<string>('osm_anchor');
    const admin = crypto.randomUUID();
    await test.db.prepare("INSERT INTO users (id, email_domain, email_hash, display_name, role, created_at) VALUES (?, 'nitw.ac.in', ?, 'A', 'MODERATOR_ADMIN', 1)").bind(admin, admin).run();
    await test.db.prepare(`INSERT INTO spatial_overrides (osm_anchor, name, aliases, updated_by, updated_at) VALUES (?, 'Local Name', '["lh"]', ?, 1)`).bind(anchor, admin).run();
    await apply(test.db, await renderSeedSql('sha', NOW));
    const row = await test.db.prepare('SELECT override_name, aliases FROM spatial_assets WHERE osm_anchor = ?').bind(anchor).first<{ override_name: string; aliases: string }>();
    expect(row?.override_name).toBe('Local Name');
    expect(JSON.parse(row!.aliases)).toContain('lh');
  });
});
