// FR-14/FR-15: the 7-state machine, its rejections, the AFTER-photo gate and append-only history.
import type { IssueDetail } from '@nitw/shared';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { seedSpatial } from '../features/spatial/seed';
import { logger } from '../shared/logger';
import { createTestDb } from './d1';
import { fileIssue, issueRow, makeEnv, makeUser, patchStatus, row, type TestUser } from './lifecycle-helpers';
import { call, FILES, upload } from './report-helpers';

vi.spyOn(logger, 'info').mockImplementation(() => {});
vi.spyOn(logger, 'error').mockImplementation(() => {});

let test: Awaited<ReturnType<typeof createTestDb>>;
let env: ReturnType<typeof makeEnv>;
let student: TestUser;
let resolver: TestUser;
let admin: TestUser;
const NOTE = 'Replaced the corridor tube light';
// A fresh reporter each time: the real 10-issues/day quota (NFR-04) applies in tests too.
const electrical = async (title: string) => fileIssue(env, await makeUser(env, 'STUDENT'), { category: 'ELECTRICAL_LIGHTING', title });
const afterPhoto = async (user = resolver) => [{ storageKey: (await upload(env, user.token, 'image/webp', FILES.webp, 'AFTER')).storageKey }];
const history = (publicId: string) =>
  test.db.prepare('SELECT h.event_type, h.from_status, h.to_status, h.note FROM status_history h JOIN issues i ON i.id = h.issue_id WHERE i.public_id = ? ORDER BY h.created_at, h.rowid').bind(publicId).all<Record<string, string | null>>();

beforeAll(async () => {
  test = await createTestDb();
  await seedSpatial(test.db, 'test');
  env = makeEnv(test.db);
  student = await makeUser(env, 'STUDENT');
  resolver = await makeUser(env, 'RESOLVER', { zones: ['MHOST'], categories: ['ELECTRICAL_LIGHTING', 'WATER_SUPPLY'] });
  admin = await makeUser(env, 'MODERATOR_ADMIN');
});
afterAll(() => test.dispose());

describe('who may change status', () => {
  it('needs an in-scope resolver or a moderator', async () => {
    const id = await electrical('Scope check');
    const outsider = await makeUser(env, 'RESOLVER', { zones: ['ACAD'], categories: ['ELECTRICAL_LIGHTING'] });
    expect((await call(env, null, 'PATCH', `/api/issues/${id}/status`, { json: { to: 'Acknowledged' } })).status).toBe(401);
    expect((await patchStatus(env, student.token, id, { to: 'Acknowledged' })).status).toBe(403);
    expect((await patchStatus(env, outsider.token, id, { to: 'Acknowledged' })).status).toBe(403);
    expect((await patchStatus(env, admin.token, id, { to: 'Acknowledged' })).status).toBe(200);
  });
});

describe('state-machine rejections', () => {
  it('forbids Open -> Resolved without an explicit instant-fix note', async () => {
    const id = await electrical('Instant fix');
    expect((await patchStatus(env, resolver.token, id, { to: 'Resolved', afterMedia: await afterPhoto() })).status).toBe(422);
    expect((await patchStatus(env, resolver.token, id, { to: 'Resolved', instantFix: true, note: 'short', afterMedia: await afterPhoto() })).status).toBe(422);
    expect((await patchStatus(env, resolver.token, id, { to: 'Resolved', instantFix: true, note: NOTE, afterMedia: await afterPhoto() })).status).toBe(200);
  });

  it('blocks Resolved on a physical category without an AFTER photo', async () => {
    const id = await electrical('Photo gate');
    await patchStatus(env, resolver.token, id, { to: 'In progress' });
    const res = await patchStatus(env, resolver.token, id, { to: 'Resolved', note: NOTE });
    expect(res.status).toBe(422);
    expect(await res.text()).toContain('AFTER photo');
    expect((await issueRow(test.db, id))!.status).toBe('In progress');
  });

  it('requires a reason code to archive, and Archived is terminal', async () => {
    const id = await electrical('Archive me');
    expect((await patchStatus(env, resolver.token, id, { to: 'Archived' })).status).toBe(422);
    expect((await patchStatus(env, resolver.token, id, { to: 'Archived', archiveReason: 'MAYBE' })).status).toBe(422);
    expect((await patchStatus(env, resolver.token, id, { to: 'Archived', archiveReason: 'DUPLICATE' })).status).toBe(200);
    expect((await issueRow(test.db, id))!.archive_reason).toBe('DUPLICATE');
    for (const to of ['Open', 'Reopened', 'In progress']) expect((await patchStatus(env, resolver.token, id, { to })).status).toBe(409);
  });

  it('rejects AFTER photos outside a resolution and unknown statuses', async () => {
    const id = await electrical('Stray photo');
    expect((await patchStatus(env, resolver.token, id, { to: 'Acknowledged', afterMedia: await afterPhoto() })).status).toBe(422);
    expect((await patchStatus(env, resolver.token, id, { to: 'Done' })).status).toBe(422);
  });
});

describe('the AFTER-photo gate (FR-15)', () => {
  it('walks Open -> Acknowledged -> In progress -> Resolved with proof, writing history each step', async () => {
    const id = await electrical('Full path');
    expect((await patchStatus(env, resolver.token, id, { to: 'Acknowledged' })).status).toBe(200);
    expect((await issueRow(test.db, id))!.acknowledged_at).not.toBeNull();
    expect((await patchStatus(env, resolver.token, id, { to: 'In progress', note: 'Electrician assigned' })).status).toBe(200);
    // Citizens cannot mint AFTER uploads; a BEFORE-phase upload cannot stand in for one.
    const presign = await call(env, student.token, 'POST', '/api/uploads/presign', { json: { filename: 'a', contentType: 'image/webp', bytes: FILES.webp.length, phase: 'AFTER' } });
    expect(presign.status).toBe(403);
    const before = await upload(env, resolver.token, 'image/webp', FILES.webp, 'BEFORE');
    expect((await patchStatus(env, resolver.token, id, { to: 'Resolved', afterMedia: [{ storageKey: before.storageKey }] })).status).toBe(422);
    const res = await patchStatus(env, resolver.token, id, { to: 'Resolved', note: NOTE, afterMedia: await afterPhoto() });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: 'Resolved', resolutionCycle: 1, pendingPhotoProof: false, overrideRequested: false });

    const issue = (await issueRow(test.db, id))!;
    expect(issue.resolved_by_user_id).toBe(resolver.id);
    const after = await row<{ kind: string; phase: string }>(test.db, "SELECT r.kind, e.phase FROM evidence_media e JOIN issue_reports r ON r.id = e.report_id WHERE e.issue_id = ? AND e.phase = 'AFTER'", issue.id);
    expect(after).toEqual({ kind: 'resolution_note', phase: 'AFTER' });
    expect((await history(id)).results.map((h) => `${h.event_type}:${h.from_status}->${h.to_status}`)).toEqual([
      'CREATED:null->Open', 'STATUS_CHANGE:Open->Acknowledged', 'STATUS_CHANGE:Acknowledged->In progress', 'STATUS_CHANGE:In progress->Resolved',
    ]);
    const detail = (await (await call(env, null, 'GET', `/api/issues/${id}`)).json()) as IssueDetail;
    expect(detail.evidence.map((e) => e.phase)).toEqual(['BEFORE', 'AFTER']);
  });

  it('lets WIFI / WATER / MESS close on a structured note instead', async () => {
    const id = await fileIssue(env, await makeUser(env, 'STUDENT'), { category: 'WATER_SUPPLY', title: 'Low pressure' });
    await patchStatus(env, resolver.token, id, { to: 'In progress' });
    expect((await patchStatus(env, resolver.token, id, { to: 'Resolved', note: 'too short' })).status).toBe(422);
    const res = await patchStatus(env, resolver.token, id, { to: 'Resolved', note: 'Pump valve replaced, pressure normal', resolutionRef: 'PWD-4471' });
    expect(res.status).toBe(200);
    const note = await row<{ body: string }>(test.db, "SELECT r.body FROM issue_reports r JOIN issues i ON i.id = r.issue_id WHERE i.public_id = ? AND r.kind = 'resolution_note'", id);
    expect(note!.body).toContain('Ref: PWD-4471');
  });

  it('needs two different moderators for an emergency override (audit R3), flagged Pending photo proof', async () => {
    const second = await makeUser(env, 'MODERATOR_ADMIN');
    const id = await electrical('Fixed after dark');
    await patchStatus(env, admin.token, id, { to: 'In progress' });
    const override = { to: 'Resolved', note: NOTE, emergencyOverride: true };
    expect((await patchStatus(env, resolver.token, id, override)).status).toBe(403);

    const requested = await patchStatus(env, admin.token, id, override);
    expect(requested.status).toBe(202);
    expect(await requested.json()).toMatchObject({ status: 'In progress', overrideRequested: true });
    expect((await issueRow(test.db, id))!.status).toBe('In progress');
    // The requester can neither approve through the API nor in the database.
    expect((await patchStatus(env, admin.token, id, override)).status).toBe(409);
    await expect(test.db.prepare('UPDATE emergency_overrides SET approved_by = requested_by').run()).rejects.toThrow(/CHECK/);

    expect((await patchStatus(env, second.token, id, override)).status).toBe(200);
    expect(await issueRow(test.db, id)).toMatchObject({ status: 'Resolved', pending_photo_proof: 1 });
    expect((await history(id)).results.at(-1)!.note).toMatch(/^Pending photo proof \(override requested by .+, approved by .+\)/);
  });
});

describe('reopen, races and immutability', () => {
  it('reopens manually into a new cycle with a 24 h SLA', async () => {
    const id = await electrical('Manual reopen');
    await patchStatus(env, resolver.token, id, { to: 'Resolved', instantFix: true, note: NOTE, afterMedia: await afterPhoto() });
    const res = await patchStatus(env, resolver.token, id, { to: 'Reopened', note: 'Flickering again' });
    expect(res.status).toBe(200);
    const issue = (await issueRow(test.db, id))!;
    expect(issue).toMatchObject({ status: 'Reopened', reopen_count: 1, resolution_cycle: 2, escalation_tier: 2 });
    expect(Math.abs(issue.sla_due_at! - (Date.now() + 24 * 3600_000))).toBeLessThan(60_000);
    expect((await history(id)).results.at(-1)!.event_type).toBe('REOPENED');
  });

  it('lets exactly one of two racing transitions land', async () => {
    const id = await electrical('Race');
    const statuses = (await Promise.all([patchStatus(env, resolver.token, id, { to: 'Acknowledged' }), patchStatus(env, admin.token, id, { to: 'Acknowledged' })]))
      .map((r) => r.status)
      .sort();
    expect(statuses).toEqual([200, 409]);
    expect((await history(id)).results.filter((h) => h.event_type === 'STATUS_CHANGE')).toHaveLength(1);
  });

  it('keeps status_history append-only (migration 0001 triggers)', async () => {
    await expect(test.db.prepare("UPDATE status_history SET note = 'edited'").run()).rejects.toThrow(/append-only/);
    await expect(test.db.prepare('DELETE FROM status_history').run()).rejects.toThrow(/append-only/);
  });

  it('shows the allowed next states only to people who can manage the issue', async () => {
    const id = await electrical('Viewer');
    const as = async (token: string | null) => ((await (await call(env, token, 'GET', `/api/issues/${id}`)).json()) as IssueDetail).viewer;
    expect(await as(null)).toBeNull();
    expect((await as(student.token))!.allowedNext).toEqual([]);
    expect((await as(resolver.token))!.allowedNext).toContain('Acknowledged');
  });
});
