import { drizzle } from 'drizzle-orm/d1';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { seedSpatial } from '../features/spatial/seed';
import { escalationContacts, escalationLogs, issues, statusHistory } from '../shared/db/schema';
import { createTestDb } from './d1';

let test: Awaited<ReturnType<typeof createTestDb>>;

beforeAll(async () => {
  test = await createTestDb();
  await seedSpatial(test.db, 'test');
  const orm = drizzle(test.db);
  await orm.insert(issues).values({
    id: 'issue-1', publicId: 'NITW-INFRA-CAMP-000001', category: 'OTHER', title: 't', description: 'd',
    severity: 'low', zoneCode: 'CAMP', snapType: 'OPEN_ZONE', latitude: 17.983, longitude: 79.531,
  });
  await orm.insert(statusHistory).values({ id: 'h1', issueId: 'issue-1', eventType: 'CREATED', actorLabel: 'a' });
  await orm.insert(escalationContacts).values({
    id: 'c1', tier: 1, roleTitle: 'r', officeName: 'o', slaAckHours: 1, slaResolveHours: 2,
  });
  await orm.insert(escalationLogs).values({
    id: 'l1', issueId: 'issue-1', contactId: 'c1', tier: 1, channel: 'email', triggeredBy: 'USER_TAP',
  });
});
afterAll(() => test.dispose());

describe.each([
  ['status_history', 'h1', "note = 'edited'", "(id, issue_id, event_type, actor_label, created_at) VALUES ('h1', 'issue-1', 'CREATED', 'forged', 0)"],
  ['escalation_logs', 'l1', 'tier = 4', "(id, issue_id, contact_id, tier, channel, triggered_by, created_at) VALUES ('l1', 'issue-1', 'c1', 4, 'x', 'USER_TAP', 0)"],
])('%s is append-only', (table, id, change, replacement) => {
  const rows = async () => (await test.db.prepare(`SELECT * FROM ${table}`).all()).results;

  it.each([
    ['UPDATE', `UPDATE ${table} SET ${change} WHERE id = '${id}'`],
    ['DELETE', `DELETE FROM ${table} WHERE id = '${id}'`],
    ['INSERT OR REPLACE', `INSERT OR REPLACE INTO ${table} ${replacement}`],
  ])('rejects %s', async (_verb, statement) => {
    const before = await rows();
    await expect(test.db.prepare(statement).run()).rejects.toThrow(`${table} is append-only`);
    expect(await rows()).toEqual(before);
  });
});
