// FR-12 "I saw it too": 1 per user per issue, never the creator or an assignee, 30/user/hour, atomic.
import { ANONYMOUS_AUTHOR } from '@nitw/shared';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { seedSpatial } from '../features/spatial/seed';
import { logger } from '../shared/logger';
import { createTestDb } from './d1';
import { fileIssue, issueRow, makeEnv, makeUser, observe, row, type TestUser } from './lifecycle-helpers';
import { FILES, upload } from './report-helpers';

vi.spyOn(logger, 'info').mockImplementation(() => {});
vi.spyOn(logger, 'error').mockImplementation(() => {});

let test: Awaited<ReturnType<typeof createTestDb>>;
let env: ReturnType<typeof makeEnv>;
let creator: TestUser;
let witness: TestUser;
let publicId: string;
const count = async (id = publicId) => (await issueRow(test.db, id))!.observation_count;

beforeAll(async () => {
  test = await createTestDb();
  await seedSpatial(test.db, 'test');
  env = makeEnv(test.db);
  creator = await makeUser(env, 'STUDENT');
  witness = await makeUser(env, 'STUDENT');
  publicId = await fileIssue(env, creator, { title: 'Router dead' });
});
afterAll(() => test.dispose());

describe('POST /api/issues/:publicId/observe', () => {
  it('needs sign-in and a well-formed id', async () => {
    expect((await observe(env, '', publicId)).status).toBe(401);
    expect((await observe(env, witness.token, 'NITW-INFRA-MHOST-ILOU00')).status).toBe(422);
    expect((await observe(env, witness.token, 'NITW-INFRA-MHOST-ZZZZZZ')).status).toBe(404);
  });

  it('counts a witness once, atomically, with report and history rows', async () => {
    expect(await count()).toBe(1); // the creator's own report
    const res = await observe(env, witness.token, publicId, { note: 'Same in C-216', severityVote: 'high' });
    expect(res.status).toBe(201);
    expect(await res.json()).toEqual({ observationCount: 2 });
    const issue = (await issueRow(test.db, publicId))!;
    const report = await row<Record<string, unknown>>(test.db, "SELECT * FROM issue_reports WHERE issue_id = ? AND kind = 'observation'", issue.id);
    expect(report).toMatchObject({ author_user_id: witness.id, body: 'Same in C-216', severity_vote: 'high', is_pseudonymous: 0 });
    expect(await row(test.db, "SELECT 1 FROM status_history WHERE issue_id = ? AND event_type = 'OBSERVED'", issue.id)).not.toBeNull();

    const again = await observe(env, witness.token, publicId);
    expect(again.status).toBe(409);
    expect(await count()).toBe(2);
  });

  it('refuses the creator, named or pseudonymous', async () => {
    expect((await observe(env, creator.token, publicId)).status).toBe(409);
    const shy = await makeUser(env, 'FACULTY_STAFF');
    const hidden = await fileIssue(env, shy, { isPseudonymous: true, title: 'Anonymous creator' });
    expect((await observe(env, shy.token, hidden)).status).toBe(409);
    expect(await count(hidden)).toBe(1);
  });

  it('refuses the assigned resolver, but not a resolver from another queue', async () => {
    const assigned = await makeUser(env, 'RESOLVER', { zones: ['MHOST'], categories: ['WIFI_NETWORK'] });
    const elsewhere = await makeUser(env, 'RESOLVER', { zones: ['ACAD'], categories: ['WIFI_NETWORK'] });
    expect((await observe(env, assigned.token, publicId)).status).toBe(403);
    expect((await observe(env, elsewhere.token, publicId)).status).toBe(201);
  });

  it('stores a pseudonymous observation with no author FK', async () => {
    const quiet = await makeUser(env, 'STUDENT');
    expect((await observe(env, quiet.token, publicId, { isPseudonymous: true })).status).toBe(201);
    const issue = (await issueRow(test.db, publicId))!;
    const anon = await row<Record<string, unknown>>(test.db, "SELECT * FROM issue_reports WHERE issue_id = ? AND is_pseudonymous = 1 AND kind = 'observation'", issue.id);
    expect(anon).toMatchObject({ author_user_id: null, author_label: ANONYMOUS_AUTHOR });
    expect(await row(test.db, 'SELECT 1 FROM issue_reports WHERE author_user_id = ?', quiet.id)).toBeNull();
  });

  it('attaches one OBSERVATION photo, and refuses BEFORE-phase uploads', async () => {
    const shooter = await makeUser(env, 'STUDENT');
    const before = await upload(env, shooter.token, 'image/webp', FILES.webp, 'BEFORE');
    expect((await observe(env, shooter.token, publicId, { media: [{ storageKey: before.storageKey }] })).status).toBe(422);
    const shot = await upload(env, shooter.token, 'image/webp', FILES.webp, 'OBSERVATION');
    expect((await observe(env, shooter.token, publicId, { media: [{ storageKey: shot.storageKey }] })).status).toBe(201);
    expect(await row(test.db, "SELECT 1 FROM evidence_media WHERE storage_key = ? AND phase = 'OBSERVATION'", shot.storageKey)).not.toBeNull();
  });

  it('lets exactly one of two racing taps through', async () => {
    const racer = await makeUser(env, 'STUDENT');
    const before = await count();
    const statuses = (await Promise.all([observe(env, racer.token, publicId), observe(env, racer.token, publicId)])).map((r) => r.status).sort();
    expect(statuses).toEqual([201, 409]);
    expect(await count()).toBe(before + 1);
  });

  it('refuses observations on resolved issues (Still broken is the path there)', async () => {
    const closed = await fileIssue(env, creator, { title: 'Closed already' });
    await test.db.prepare("UPDATE issues SET status = 'Resolved' WHERE public_id = ?").bind(closed).run();
    expect((await observe(env, witness.token, closed)).status).toBe(409);
  });

  it('allows 30 attempts per user per hour, then 429 (NFR-04)', async () => {
    const busy = await makeUser(env, 'STUDENT');
    for (let i = 0; i < 30; i++) expect([201, 409]).toContain((await observe(env, busy.token, publicId)).status);
    const res = await observe(env, busy.token, publicId);
    expect(res.status).toBe(429);
  });

  it('demands Turnstile outside the dev bypass', async () => {
    const strict = makeEnv(test.db, { ENVIRONMENT: 'staging', DEV_AUTH_BYPASS: 'false' });
    expect((await observe(strict, (await makeUser(strict, 'STUDENT')).token, publicId)).status).toBe(403);
  });
});
