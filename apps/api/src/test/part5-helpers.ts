// Part 5 fixtures: a seeded database with the contact matrix, and the actions the suites repeat.
import type { D1Database } from '@cloudflare/workers-types';
import { seedEscalationContacts } from '../features/sla/contacts-seed';
import { seedSpatial } from '../features/spatial/seed';
import { loadConfig } from '../shared/config';
import { createTestDb } from './d1';
import { fileIssue, makeEnv, makeUser, patchStatus, type TestUser } from './lifecycle-helpers';
import { call, FILES, upload } from './report-helpers';

export async function setup() {
  const test = await createTestDb();
  await seedSpatial(test.db, 'test');
  await seedEscalationContacts(test.db);
  const env = makeEnv(test.db);
  const resolver = await makeUser(env, 'RESOLVER', { zones: ['MHOST'], categories: ['WATER_SUPPLY', 'ELECTRICAL_LIGHTING'] });
  return { test, env, resolver, config: loadConfig(env) };
}
export type World = Awaited<ReturnType<typeof setup>>;

/** A fresh reporter each time (10 issues/day quota). MHOST, because the default pin is a hostel. */
export async function water(world: World, overrides: Record<string, unknown> = {}) {
  const student = await makeUser(world.env, 'STUDENT');
  const publicId = await fileIssue(world.env, student, { category: 'WATER_SUPPLY', title: 'No water on floor 2', ...overrides });
  return { student, publicId };
}

export async function resolve(world: World, publicId: string, by: TestUser = world.resolver) {
  const { storageKey } = await upload(world.env, by.token, 'image/webp', FILES.webp, 'AFTER');
  const res = await patchStatus(world.env, by.token, publicId, { to: 'Resolved', afterMedia: [{ storageKey }], instantFix: true, note: 'Replaced the supply valve' });
  if (res.status !== 200) throw new Error(`resolve ${res.status}: ${await res.text()}`);
}

export const all = async <T>(db: D1Database, sql: string, ...args: unknown[]) => (await db.prepare(sql).bind(...args).all<T>()).results;

export const noticesFor = (world: World, userId: string) =>
  all<{ type: string; title: string; read_at: number | null }>(world.test.db, 'SELECT type, title, read_at FROM notifications WHERE user_id = ? ORDER BY rowid', userId);

export const escalations = (world: World, publicId: string) =>
  all<{ tier: number; triggered_by: string; channel: string }>(
    world.test.db,
    'SELECT e.tier, e.triggered_by, e.channel FROM escalation_logs e JOIN issues i ON i.id = e.issue_id WHERE i.public_id = ? ORDER BY e.rowid',
    publicId,
  );

export const ticket = (world: World, token: string, publicId: string, json: Record<string, unknown>) =>
  call(world.env, token, 'PATCH', `/api/triage/${publicId}/ticket`, { json });
