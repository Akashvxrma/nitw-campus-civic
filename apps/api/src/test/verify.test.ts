// FR-16: conflict-of-interest guard, 1 vote per cycle, Verified Resolved, auto-reopen and CHRONIC_REOPEN.
import type { VerifyResult } from '@nitw/shared';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { seedSpatial } from '../features/spatial/seed';
import { logger } from '../shared/logger';
import { createTestDb } from './d1';
import { fileIssue, issueRow, makeEnv, makeUser, patchStatus, row, vote, type TestUser } from './lifecycle-helpers';

vi.spyOn(logger, 'info').mockImplementation(() => {});
vi.spyOn(logger, 'error').mockImplementation(() => {});

let test: Awaited<ReturnType<typeof createTestDb>>;
let env: ReturnType<typeof makeEnv>;
let resolver: TestUser;
let voters: TestUser[];
const HOUR = 3600_000;
const FIX = 'Access point rebooted and re-seated';
const broken = { verdict: 'STILL_BROKEN', note: 'Still no signal in C wing' };

/** A Wi-Fi issue (note-proof) filed by its own reporter and resolved by the scoped resolver. */
async function resolvedIssue(reporter?: TestUser) {
  const id = await fileIssue(env, reporter ?? (await makeUser(env, 'STUDENT')), { title: 'Wi-Fi down' });
  expect((await patchStatus(env, resolver.token, id, { to: 'Resolved', instantFix: true, note: FIX })).status).toBe(200);
  return id;
}
const cast = async (user: TestUser, id: string, body: Record<string, unknown>) => {
  const res = await vote(env, user.token, id, body);
  return { status: res.status, body: res.ok ? ((await res.json()) as VerifyResult) : null };
};

beforeAll(async () => {
  test = await createTestDb();
  await seedSpatial(test.db, 'test');
  env = makeEnv(test.db);
  resolver = await makeUser(env, 'RESOLVER', { zones: ['MHOST'], categories: ['WIFI_NETWORK'] });
  voters = await Promise.all([1, 2, 3].map(() => makeUser(env, 'STUDENT')));
});
afterAll(() => test.dispose());

describe('conflict of interest', () => {
  it('rejects the resolver who closed this cycle, and the RESOLVER role in general', async () => {
    const id = await resolvedIssue();
    expect((await cast(resolver, id, { verdict: 'VERIFIED' })).status).toBe(403);
    const otherResolver = await makeUser(env, 'RESOLVER', { zones: ['ACAD'], categories: ['WIFI_NETWORK'] });
    expect((await cast(otherResolver, id, { verdict: 'VERIFIED' })).status).toBe(403);
  });

  it('rejects a moderator who resolved via override from verifying it', async () => {
    const admin = await makeUser(env, 'MODERATOR_ADMIN');
    const id = await fileIssue(env, await makeUser(env, 'STUDENT'), { title: 'Admin fix' });
    await patchStatus(env, admin.token, id, { to: 'Resolved', instantFix: true, note: FIX });
    expect((await cast(admin, id, { verdict: 'VERIFIED' })).status).toBe(403);
  });

  it('only verifies resolved issues', async () => {
    const id = await fileIssue(env, await makeUser(env, 'STUDENT'), { title: 'Still open' });
    expect((await cast(voters[0]!, id, { verdict: 'VERIFIED' })).status).toBe(409);
  });
});

describe('Verify fix', () => {
  it('counts one vote per user per cycle and marks Verified Resolved at 2', async () => {
    const id = await resolvedIssue();
    const first = await cast(voters[0]!, id, { verdict: 'VERIFIED' });
    expect(first).toMatchObject({ status: 201, body: { verifiedCount: 1, verifiedResolved: false } });
    expect((await cast(voters[0]!, id, { verdict: 'VERIFIED' })).status).toBe(409);
    expect((await cast(voters[0]!, id, broken)).status).toBe(409); // switching sides is still a second vote
    const second = await cast(voters[1]!, id, { verdict: 'VERIFIED' });
    expect(second.body).toMatchObject({ verifiedCount: 2, verifiedResolved: true, status: 'Resolved' });
    const issue = (await issueRow(test.db, id))!;
    expect(await row(test.db, "SELECT 1 FROM status_history WHERE issue_id = ? AND event_type = 'VERIFIED'", issue.id)).not.toBeNull();
  });

  it('accepts the original reporter alone after 48 h with no disputes, not before', async () => {
    const reporter = await makeUser(env, 'STUDENT');
    const early = await resolvedIssue(reporter);
    expect((await cast(reporter, early, { verdict: 'VERIFIED' })).body!.verifiedResolved).toBe(false);
    const late = await resolvedIssue(reporter);
    await test.db.prepare('UPDATE issues SET resolved_at = resolved_at - ? WHERE public_id = ?').bind(49 * HOUR, late).run();
    expect((await cast(reporter, late, { verdict: 'VERIFIED' })).body!.verifiedResolved).toBe(true);
  });

  it('needs a note to say Still broken', async () => {
    const id = await resolvedIssue();
    expect((await cast(voters[0]!, id, { verdict: 'STILL_BROKEN' })).status).toBe(422);
  });
});

describe('auto-reopen', () => {
  it('reopens at 2 disputes within 7 days: new cycle, 24 h SLA, Tier 2', async () => {
    const id = await resolvedIssue();
    expect((await cast(voters[0]!, id, broken)).body).toMatchObject({ disputedCount: 1, status: 'Resolved', reopened: false });
    const second = await cast(voters[1]!, id, { ...broken, isPseudonymous: true });
    expect(second.body).toMatchObject({ disputedCount: 2, status: 'Reopened', reopened: true, chronicReopen: false });
    const issue = (await issueRow(test.db, id))!;
    expect(issue).toMatchObject({ reopen_count: 1, resolution_cycle: 2, escalation_tier: 2, verified_at: null });
    expect(Math.abs(issue.sla_due_at! - (Date.now() + 24 * HOUR))).toBeLessThan(60_000);
    expect(await row(test.db, "SELECT 1 FROM status_history WHERE issue_id = ? AND event_type = 'REOPENED' AND to_status = 'Reopened'", issue.id)).not.toBeNull();
    // The pseudonymous dispute note carries no author FK.
    expect(await row(test.db, "SELECT 1 FROM issue_reports WHERE issue_id = ? AND kind = 'dispute_note' AND author_user_id = ?", issue.id, voters[1]!.id)).toBeNull();
    // A late vote on the old cycle finds nothing to verify.
    expect((await cast(voters[2]!, id, broken)).status).toBe(409);
  });

  it('flags CHRONIC_REOPEN and escalates to Tier 3 on the third reopen, with fresh votes each cycle', async () => {
    const id = await resolvedIssue();
    for (let cycle = 1; cycle <= 3; cycle++) {
      if (cycle > 1) expect((await patchStatus(env, resolver.token, id, { to: 'Resolved', note: FIX })).status).toBe(200);
      expect((await cast(voters[0]!, id, broken)).status).toBe(201); // same voters, new cycle
      const result = await cast(voters[1]!, id, broken);
      expect(result.body!.reopened).toBe(true);
      expect(result.body!.chronicReopen).toBe(cycle === 3);
    }
    const issue = (await issueRow(test.db, id))!;
    expect(issue).toMatchObject({ reopen_count: 3, resolution_cycle: 4, chronic_reopen: 1, escalation_tier: 3 });
    expect(await row(test.db, "SELECT 1 FROM status_history WHERE issue_id = ? AND event_type = 'ESCALATED' AND note LIKE 'CHRONIC_REOPEN%'", issue.id)).not.toBeNull();
  });

  it('does not reopen on disputes more than 7 days after resolution', async () => {
    const id = await resolvedIssue();
    await test.db.prepare('UPDATE issues SET resolved_at = resolved_at - ? WHERE public_id = ?').bind(8 * 24 * HOUR, id).run();
    await cast(voters[0]!, id, broken);
    expect((await cast(voters[1]!, id, broken)).body).toMatchObject({ disputedCount: 2, status: 'Resolved', reopened: false });
  });
});
