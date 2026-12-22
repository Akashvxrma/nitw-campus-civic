// Phase A1: pseudonymous rows carry no user FK; per-issue voter HMACs and per-object upload tags link nothing.
import { ANONYMOUS_AUTHOR } from '@nitw/shared';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { seedSpatial } from '../features/spatial/seed';
import { emailHash, issueVoterHmac, reporterHmac, scopedPseudonym, sha256Hex } from '../shared/escrow';
import { logger } from '../shared/logger';
import { createTestDb } from './d1';
import { testSecrets } from './env';
import { fileIssue, makeEnv, makeUser, row, type TestUser } from './lifecycle-helpers';
import { call, FILES, signIn, upload } from './report-helpers';

vi.spyOn(logger, 'info').mockImplementation(() => {});
vi.spyOn(logger, 'error').mockImplementation(() => {});

const KEY = testSecrets.ESCROW_ENCRYPTION_KEY;
let test: Awaited<ReturnType<typeof createTestDb>>;
let env: ReturnType<typeof makeEnv>;
let author: TestUser;

type Report = { id: string; issue_id: string; author_user_id: string | null; author_label: string; is_pseudonymous: number; reporter_hmac: string | null };
const reportOf = (publicId: string) =>
  row<Report>(test.db, "SELECT r.* FROM issue_reports r JOIN issues i ON i.id = r.issue_id WHERE i.public_id = ? AND r.kind = 'initial_report'", publicId);

beforeAll(async () => {
  test = await createTestDb();
  await seedSpatial(test.db, 'test');
  env = makeEnv(test.db);
  author = await makeUser(env, 'STUDENT');
});
afterAll(() => test.dispose());

describe('issue_reports pseudonymity', () => {
  it('stores no author FK on a pseudonymous report, only a per-issue voter HMAC', async () => {
    const publicId = await fileIssue(env, author, { isPseudonymous: true, title: 'Anonymous leak' });
    const report = (await reportOf(publicId))!;
    expect(report.author_user_id).toBeNull();
    expect(report.author_label).toBe(ANONYMOUS_AUTHOR);
    expect(report.reporter_hmac).toBe(await issueVoterHmac(author.id, report.issue_id, KEY));
    // Not the issue's global HMAC: report rows cannot be joined to issues.reporter_hmac or across issues.
    const issue = await row<{ reporter_hmac: string }>(test.db, 'SELECT reporter_hmac FROM issues WHERE id = ?', report.issue_id);
    expect(issue!.reporter_hmac).toBe(await reporterHmac(author.id, KEY));
    expect(report.reporter_hmac).not.toBe(issue!.reporter_hmac);
  });

  it('keeps the author on a named report, with a voter HMAC that differs per issue', async () => {
    const first = (await reportOf(await fileIssue(env, author, { title: 'Named one' })))!;
    const second = (await reportOf(await fileIssue(env, author, { title: 'Named two' })))!;
    expect(first.author_user_id).toBe(author.id);
    expect(first.reporter_hmac).not.toBe(second.reporter_hmac);
  });

  it('is enforced by a CHECK constraint, not only by the service', async () => {
    const { issue_id: issueId } = (await reportOf(await fileIssue(env, author, { title: 'Check me' })))!;
    const insert = (pseudonymous: number, authorId: string | null) =>
      test.db
        .prepare("INSERT INTO issue_reports (id, issue_id, author_user_id, is_pseudonymous, author_label, kind, created_at) VALUES (?, ?, ?, ?, 'x', 'observation', 0)")
        .bind(crypto.randomUUID(), issueId, authorId, pseudonymous)
        .run();
    await expect(insert(1, author.id)).rejects.toThrow(/CHECK constraint failed/);
    await expect(insert(0, null)).rejects.toThrow(/CHECK constraint failed/);
  });

  it('never exposes reporter identifiers on the public detail view', async () => {
    const publicId = await fileIssue(env, author, { isPseudonymous: true, title: 'Detail leak check' });
    const text = await (await call(env, null, 'GET', `/api/issues/${publicId}`)).text();
    const { issue_id: issueId } = (await reportOf(publicId))!;
    for (const secret of [author.id, author.name, await reporterHmac(author.id, KEY), await issueVoterHmac(author.id, issueId, KEY), 'reporterHmac', 'creatorUserId']) {
      expect(text).not.toContain(secret);
    }
    expect(JSON.parse(text).authorDisplay).toBe(ANONYMOUS_AUTHOR);
  });
});

describe('upload owner tags', () => {
  it('differ per object, so two uploads by one person are not linkable', async () => {
    const a = await upload(env, author.token, 'image/webp', FILES.webp);
    const b = await upload(env, author.token, 'image/webp', FILES.webp);
    const tag = (key: string) => testSecrets.MEDIA_BUCKET.objects.get(key)!.customMetadata!.owner;
    expect(tag(a.storageKey)).not.toBe(tag(b.storageKey));
    expect(tag(a.storageKey)).not.toBe(await scopedPseudonym('upload', author.id, KEY));
  });
});

describe('rate_limit_hits', () => {
  it('stores a keyed pseudonym per scope, never a plain hash of the address or user id', async () => {
    const ip = '203.0.113.7';
    await call(env, null, 'POST', '/api/auth/refresh', { headers: { 'CF-Connecting-IP': ip, Origin: 'http://localhost:5173' } });
    await upload(env, author.token, 'image/webp', FILES.webp);
    const { results } = await test.db.prepare('SELECT key FROM rate_limit_hits').all<{ key: string }>();
    const keys = results.map((r) => r.key);
    expect(keys).toContain(`session:${await scopedPseudonym('quota', `session:${ip}`, KEY)}`);
    const presign = `presign:${await scopedPseudonym('quota', `presign:${author.id}`, KEY)}`;
    expect(keys).toContain(presign);
    // Scopes do not share a pseudonym, so rows for one person cannot be joined across them.
    expect(presign.split(':')[1]).not.toBe(keys.find((k) => k.startsWith('upload:'))!.split(':')[1]);
    for (const plain of [await sha256Hex(ip), await sha256Hex(author.id), ip, author.id]) expect(keys.join()).not.toContain(plain);
  });
});

describe('users.email_hash', () => {
  it('is a keyed HMAC, not a plain SHA-256 of the address', async () => {
    const dev = await signIn(env, 'FACULTY_STAFF');
    const stored = await row<{ email_hash: string }>(test.db, 'SELECT email_hash FROM users WHERE id = ?', dev.user.id);
    expect(stored!.email_hash).toBe(await emailHash('dev-faculty_staff@dev.invalid', KEY));
    expect(stored!.email_hash).not.toBe(await sha256Hex('dev-faculty_staff@dev.invalid'));
  });
});
