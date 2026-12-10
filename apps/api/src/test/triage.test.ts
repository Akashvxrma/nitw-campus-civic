// FR-26: scoped queue, priority order, bulk acknowledge, ticket linking and transfer.
import type { BulkAcknowledgeResult, TriageList } from '@nitw/shared';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { logger } from '../shared/logger';
import { insertIssueRow, issueRow, makeUser, patchStatus, type TestUser } from './lifecycle-helpers';
import { all, noticesFor, setup, ticket, water, type World } from './part5-helpers';
import { call, HOSTEL } from './report-helpers';

vi.spyOn(logger, 'info').mockImplementation(() => {});
vi.spyOn(logger, 'error').mockImplementation(() => {});

let world: World;
let admin: TestUser;
let acadResolver: TestUser;
let acadIssue: string;

const queue = async (token: string, query = '') => (await (await call(world.env, token, 'GET', `/api/triage${query}`)).json()) as TriageList;
const ids = (list: TriageList) => list.items.map((i) => i.publicId);
const bulk = (token: string, publicIds: string[]) => call(world.env, token, 'POST', '/api/triage/bulk-acknowledge', { json: { publicIds } });
const reassign = (token: string, publicId: string, json: Record<string, unknown>) => call(world.env, token, 'PATCH', `/api/triage/${publicId}/reassign`, { json });

beforeAll(async () => {
  world = await setup();
  admin = await makeUser(world.env, 'MODERATOR_ADMIN');
  acadResolver = await makeUser(world.env, 'RESOLVER', { zones: ['ACAD'], categories: ['WATER_SUPPLY'] });
  acadIssue = await insertIssueRow(world.test.db, { category: 'WATER_SUPPLY', point: HOSTEL, zone: 'ACAD', snap: 'OPEN_ZONE' });
});
afterAll(() => world.test.dispose());

describe('scope', () => {
  it('refuses anonymous callers and citizens', async () => {
    const student = await makeUser(world.env, 'STUDENT');
    expect((await call(world.env, null, 'GET', '/api/triage')).status).toBe(401);
    expect((await call(world.env, student.token, 'GET', '/api/triage')).status).toBe(403);
  });

  it('shows a MHOST resolver only MHOST issues in assigned categories', async () => {
    const mine = await water(world);
    const wifi = await water(world, { category: 'WIFI_NETWORK', title: 'Router down' });
    const seen = await queue(world.resolver.token);
    expect(ids(seen)).toContain(mine.publicId);
    expect(ids(seen)).not.toContain(acadIssue);
    expect(ids(seen)).not.toContain(wifi.publicId);
    expect(seen.items.every((i) => i.zoneCode === 'MHOST')).toBe(true);
    expect(ids(await queue(world.resolver.token, '?zone=ACAD'))).toEqual([]);
    expect(ids(await queue(world.resolver.token, '?category=WIFI_NETWORK'))).toEqual([]);
  });

  it('shows a resolver with no assignment nothing, and a moderator everything or one zone', async () => {
    expect(ids(await queue((await makeUser(world.env, 'RESOLVER')).token))).toEqual([]);
    expect(ids(await queue(admin.token))).toContain(acadIssue);
    expect(ids(await queue(admin.token, '?zone=ACAD'))).toEqual([acadIssue]);
  });
});

describe('priority', () => {
  it('ranks high + many observations + overdue above a fresh low one, and filters overdue', async () => {
    const low = await water(world, { severity: 'low', title: 'Slow tap' });
    const high = await water(world, { severity: 'high', title: 'Burst pipe' });
    await world.test.db.prepare('UPDATE issues SET observation_count = 32, sla_started_at = ?, sla_due_at = ? WHERE public_id = ?')
      .bind(Date.now() - 34 * 3600_000, Date.now() - 10 * 3600_000 - 60_000, high.publicId).run();
    const list = await queue(world.resolver.token);
    expect(ids(list).indexOf(high.publicId)).toBeLessThan(ids(list).indexOf(low.publicId));
    const top = list.items.find((i) => i.publicId === high.publicId)!;
    expect(top.sla).toMatchObject({ state: 'OVERDUE', remainingHours: -10 });
    expect(top.priorityScore).toBe(55); // 40 + log2(32) + 10 h
    expect(ids(await queue(world.resolver.token, '?overdue=true'))).toEqual([high.publicId]);
  });

  it('starts the SLA at filing, by severity', async () => {
    const { publicId } = await water(world, { severity: 'medium' });
    const row = await world.test.db.prepare('SELECT sla_started_at s, sla_due_at d, created_at c FROM issues WHERE public_id = ?').bind(publicId).first<{ s: number; d: number; c: number }>();
    expect(row!.s).toBe(row!.c);
    expect(row!.d - row!.s).toBe(48 * 3600_000);
  });
});

describe('bulk acknowledge', () => {
  it('refuses the whole batch with 403 when one id is out of scope', async () => {
    const { publicId } = await water(world);
    expect((await bulk(world.resolver.token, [publicId, acadIssue])).status).toBe(403);
    expect((await issueRow(world.test.db, publicId))!.status).toBe('Open');
  });

  it('acknowledges Open issues once, with history and a watcher notice', async () => {
    const a = await water(world);
    const b = await water(world);
    const first = (await (await bulk(world.resolver.token, [a.publicId, b.publicId])).json()) as BulkAcknowledgeResult;
    expect(first.acknowledged.sort()).toEqual([a.publicId, b.publicId].sort());
    const row = (await issueRow(world.test.db, a.publicId))!;
    expect(row.status).toBe('Acknowledged');
    expect(row.acknowledged_at).toBeGreaterThan(0);
    expect(await all(world.test.db, "SELECT 1 FROM status_history h JOIN issues i ON i.id = h.issue_id WHERE i.public_id = ? AND h.to_status = 'Acknowledged'", a.publicId)).toHaveLength(1);
    expect((await noticesFor(world, a.student.id)).map((n) => n.type)).toEqual(['STATUS_CHANGE']);
    const again = (await (await bulk(world.resolver.token, [a.publicId])).json()) as BulkAcknowledgeResult;
    expect(again).toEqual({ acknowledged: [], skipped: [a.publicId] });
  });
});

describe('ticket and transfer', () => {
  it('links an external ticket in history', async () => {
    const { publicId } = await water(world);
    expect((await ticket(world, world.resolver.token, publicId, { externalTicketRef: 'EST-4411' })).status).toBe(200);
    expect(await all(world.test.db, "SELECT 1 FROM status_history h JOIN issues i ON i.id = h.issue_id WHERE i.public_id = ? AND h.event_type = 'TICKET_LINKED'", publicId)).toHaveLength(1);
    expect((await ticket(world, acadResolver.token, publicId, { externalTicketRef: 'X-1' })).status).toBe(403);
    expect((await ticket(world, world.resolver.token, publicId, {})).status).toBe(422);
  });

  it('moves a Wrong Zone issue to the new owner without changing its id or SLA clock', async () => {
    const { publicId } = await water(world);
    const before = (await issueRow(world.test.db, publicId))!;
    const res = await reassign(world.resolver.token, publicId, { zoneCode: 'ACAD', category: 'WATER_SUPPLY', note: 'This is the lab block' });
    expect(res.status).toBe(200);
    const after = (await issueRow(world.test.db, publicId))!;
    expect(after).toMatchObject({ id: before.id, sla_due_at: before.sla_due_at, status: before.status });
    expect(ids(await queue(world.resolver.token))).not.toContain(publicId);
    expect(ids(await queue(acadResolver.token))).toContain(publicId);
    expect((await noticesFor(world, acadResolver.id)).some((n) => n.type === 'ASSIGNED')).toBe(true);
    expect(await all(world.test.db, "SELECT note FROM status_history WHERE issue_id = ? AND event_type = 'REASSIGNED'", before.id)).toHaveLength(1);
    expect((await patchStatus(world.env, world.resolver.token, publicId, { to: 'Acknowledged' })).status).toBe(403);
  });
});
