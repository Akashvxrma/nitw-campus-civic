// FR-24 cron escalation, the WAITING_PARTS pause, and the FR-16 reopen alerts (audit R4).
import type { IssueDetail } from '@nitw/shared';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { seedEscalationContacts } from '../features/sla/contacts-seed';
import { isDigestRun, scheduled } from '../features/sla/scheduled';
import { runSlaSweep } from '../features/sla/sweep';
import { logger } from '../shared/logger';
import { issueRow, makeUser, patchStatus, vote } from './lifecycle-helpers';
import { all, escalations, noticesFor, resolve, setup, ticket, water, type World } from './part5-helpers';
import { call } from './report-helpers';

vi.spyOn(logger, 'info').mockImplementation(() => {});
vi.spyOn(logger, 'error').mockImplementation(() => {});

const HOUR = 3600_000;
const DAY = 24 * HOUR;
let world: World;
beforeAll(async () => {
  world = await setup();
});
afterAll(() => world.test.dispose());

const row = async (publicId: string) => (await issueRow(world.test.db, publicId))!;

describe('automated escalation', () => {
  it('reaches Tier 2 at 100% and Tier 3 at 150%, once each', async () => {
    const { publicId, student } = await water(world, { severity: 'medium' });
    const due = (await row(publicId)).sla_due_at!;
    await runSlaSweep(world.config, due - 60_000);
    expect((await row(publicId)).escalation_tier).toBe(1);

    await runSlaSweep(world.config, due + 60_000);
    await runSlaSweep(world.config, due + 60_000);
    expect((await row(publicId)).escalation_tier).toBe(2);
    expect(await escalations(world, publicId)).toEqual([{ tier: 2, triggered_by: 'AUTO_SLA', channel: 'LOG_STUB' }]);

    await runSlaSweep(world.config, due + 24 * HOUR + 60_000);
    await runSlaSweep(world.config, due + 48 * HOUR);
    expect((await row(publicId)).escalation_tier).toBe(3);
    expect((await escalations(world, publicId)).map((e) => e.tier)).toEqual([2, 3]);
    expect(await all(world.test.db, "SELECT 1 FROM status_history WHERE issue_id = ? AND event_type = 'ESCALATED'", (await row(publicId)).id)).toHaveLength(2);
    for (const userId of [student.id, world.resolver.id]) {
      expect((await noticesFor(world, userId)).filter((n) => n.type === 'SLA_ESCALATED' && n.title.includes('No water'))).toHaveLength(2);
    }
  });

  it('leaves resolved issues alone', async () => {
    const { publicId } = await water(world);
    await resolve(world, publicId);
    await runSlaSweep(world.config, Date.now() + 30 * DAY);
    expect((await row(publicId)).escalation_tier).toBe(1);
    expect(await escalations(world, publicId)).toEqual([]);
  });
});

describe('WAITING_PARTS', () => {
  it('stops the clock, capped at 14 days in total, and shows on the public timeline', async () => {
    const { publicId } = await water(world, { severity: 'medium' });
    const due = (await row(publicId)).sla_due_at!;
    const now = Date.now();
    expect((await ticket(world, world.resolver.token, publicId, { waitingParts: { eta: now + 30 * DAY, note: 'Valve on order' } })).status).toBe(200);
    const paused = await world.test.db.prepare('SELECT status, sla_paused_until u, sla_pause_total_days t, sla_due_at d FROM issues WHERE public_id = ?').bind(publicId).first<{ status: string; u: number; t: number; d: number }>();
    expect(paused).toMatchObject({ status: 'Under review', t: 14 });
    expect(paused!.u - now).toBeGreaterThanOrEqual(14 * DAY);
    expect(paused!.u - now).toBeLessThan(14 * DAY + 60_000);
    expect(paused!.d - due).toBeGreaterThan(14 * DAY - 60_000);
    expect(paused!.d - due).toBeLessThanOrEqual(14 * DAY);

    await runSlaSweep(world.config, due + 5 * DAY);
    expect((await row(publicId)).escalation_tier).toBe(1);
    // After the pause the shifted deadline applies again.
    await runSlaSweep(world.config, paused!.d + 60_000);
    expect((await row(publicId)).escalation_tier).toBe(2);

    expect((await ticket(world, world.resolver.token, publicId, { waitingParts: { eta: Date.now() + 40 * DAY } })).status).toBe(200);
    const again = await world.test.db.prepare('SELECT sla_pause_total_days t, sla_due_at d FROM issues WHERE public_id = ?').bind(publicId).first<{ t: number; d: number }>();
    expect(again!.t).toBe(14);
    expect(again!.d - due).toBeLessThan(14 * DAY + 60_000);

    const detail = (await (await call(world.env, null, 'GET', `/api/issues/${publicId}`)).json()) as IssueDetail;
    expect(detail.history.some((h) => h.note?.startsWith('WAITING_PARTS'))).toBe(true);
    expect(detail.sla?.pausedUntil).toBeGreaterThan(Date.now());
    expect(detail.ladder.map((c) => [c.tier, c.verified])).toEqual([[1, false], [2, false], [3, false], [4, false]]);
  });

  it('refuses a pause once the allowance is spent, and a past ETA', async () => {
    const { publicId } = await water(world);
    await world.test.db.prepare('UPDATE issues SET sla_pause_total_days = 14 WHERE public_id = ?').bind(publicId).run();
    expect((await ticket(world, world.resolver.token, publicId, { waitingParts: { eta: Date.now() + DAY } })).status).toBe(409);
    expect((await ticket(world, world.resolver.token, publicId, { waitingParts: { eta: Date.now() - DAY } })).status).toBe(422);
    expect((await ticket(world, world.resolver.token, publicId, { waitingParts: { eta: 9e15 } })).status).toBe(422);
    // A refused pause writes nothing, not even the ticket number sent with it.
    expect((await ticket(world, world.resolver.token, publicId, { externalTicketRef: 'EST-1', waitingParts: { eta: Date.now() + DAY } })).status).toBe(409);
    expect(await world.test.db.prepare('SELECT external_ticket_ref r FROM issues WHERE public_id = ?').bind(publicId).first('r')).toBeNull();
  });

  it('hands back the unused extension when work resumes', async () => {
    const { publicId } = await water(world);
    const due = (await row(publicId)).sla_due_at!;
    await ticket(world, world.resolver.token, publicId, { waitingParts: { eta: Date.now() + 10 * DAY } });
    expect((await patchStatus(world.env, world.resolver.token, publicId, { to: 'In progress' })).status).toBe(200);
    const after = await world.test.db.prepare('SELECT sla_paused_until u, sla_pause_total_days t, sla_due_at d FROM issues WHERE public_id = ?').bind(publicId).first<{ u: number | null; t: number; d: number }>();
    expect(after!.u).toBeNull();
    expect(after!.t).toBeLessThanOrEqual(1);
    expect(Math.abs(after!.d - due)).toBeLessThan(60_000);
  });
});

describe('reopen alerts (R4)', () => {
  async function disputeTwice(publicId: string) {
    for (let i = 0; i < 2; i++) {
      const voter = await makeUser(world.env, 'STUDENT');
      expect((await vote(world.env, voter.token, publicId, { verdict: 'STILL_BROKEN', note: 'Still dry' })).status).toBe(201);
    }
  }

  it('alerts Tier 2 on an auto-reopen, then Tier 3 as CHRONIC_REOPEN', async () => {
    const { publicId, student } = await water(world);
    await resolve(world, publicId);
    expect(await escalations(world, publicId)).toEqual([]);
    await disputeTwice(publicId);
    expect(await escalations(world, publicId)).toEqual([{ tier: 2, triggered_by: 'AUTO_SLA', channel: 'LOG_STUB' }]);
    expect((await noticesFor(world, student.id)).map((n) => n.type)).toEqual(['VERIFY_FIX', 'REOPENED']);

    await world.test.db.prepare('UPDATE issues SET reopen_count = 2 WHERE public_id = ?').bind(publicId).run();
    await resolve(world, publicId);
    await disputeTwice(publicId);
    expect((await escalations(world, publicId)).map((e) => e.tier)).toEqual([2, 3]);
    expect((await noticesFor(world, student.id)).at(-1)?.type).toBe('CHRONIC_REOPEN');
    expect((await row(publicId)).escalation_tier).toBe(3);
  });

  it('raises the same alert when staff reopen', async () => {
    const { publicId } = await water(world);
    await resolve(world, publicId);
    expect((await patchStatus(world.env, world.resolver.token, publicId, { to: 'Reopened', note: 'Leak is back' })).status).toBe(200);
    expect((await escalations(world, publicId)).map((e) => e.tier)).toEqual([2]);
  });
});

describe('manual escalation and wiring', () => {
  const tap = (token: string | null, publicId: string, json: Record<string, unknown> = {}) =>
    call(world.env, token, 'POST', `/api/issues/${publicId}/escalate`, { json });

  it('logs a USER_TAP without changing the tier', async () => {
    const { publicId, student } = await water(world);
    expect((await tap(null, publicId)).status).toBe(401);
    expect((await tap(student.token, publicId, { channel: 'PHONE', tier: 2 })).status).toBe(201);
    expect(await escalations(world, publicId)).toEqual([{ tier: 2, triggered_by: 'USER_TAP', channel: 'PHONE' }]);
    expect((await row(publicId)).escalation_tier).toBe(1);
    expect((await tap(student.token, publicId, { tier: 9 })).status).toBe(422);
  });

  it('seeds contacts idempotently', async () => {
    expect(await seedEscalationContacts(world.test.db)).toBe(0);
  });

  it('purges rate-limit hits no window can still count, once a day', async () => {
    const db = world.test.db;
    const run = (scheduledTime: number) => scheduled({ scheduledTime, cron: '*/15 * * * *', noRetry: () => {} }, world.env as never);
    const left = async () => (await all<{ key: string }>(db, "SELECT key FROM rate_limit_hits WHERE key LIKE 'purge-%' ORDER BY key")).map((r) => r.key);
    await db.prepare("INSERT INTO rate_limit_hits (key, at) VALUES ('purge-old', ?), ('purge-recent', ?)").bind(Date.now() - 24 * HOUR - 1000, Date.now() - 23 * HOUR).run();
    await run(Date.UTC(2026, 11, 11, 2, 45));
    expect(await left()).toEqual(['purge-old', 'purge-recent']);
    await run(Date.UTC(2026, 11, 11, 2, 30));
    expect(await left()).toEqual(['purge-recent']);
  });

  it('runs from the cron handler and picks the 08:00 IST digest run', async () => {
    const { publicId } = await water(world);
    await world.test.db.prepare('UPDATE issues SET sla_started_at = ?, sla_due_at = ? WHERE public_id = ?').bind(Date.now() - 49 * HOUR, Date.now() - HOUR, publicId).run();
    await scheduled({ scheduledTime: Date.now(), cron: '*/15 * * * *', noRetry: () => {} }, world.env as never);
    expect((await row(publicId)).escalation_tier).toBe(2);
    expect(isDigestRun(Date.UTC(2026, 11, 11, 2, 30))).toBe(true);
    expect(isDigestRun(Date.UTC(2026, 11, 11, 2, 45))).toBe(false);
  });
});
