// FR-27: community flags, auto-hide, review decisions, takedown and suspensions.
import type { ModerationQueue } from '@nitw/shared';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { logger } from '../shared/logger';
import { fileIssue, issueRow, type TestUser } from './lifecycle-helpers';
import { water } from './part5-helpers';
import { corroborate, detail, flag, moderate, setup6, type World6 } from './part6-helpers';
import { call, report } from './report-helpers';

vi.spyOn(logger, 'info').mockImplementation(() => {});
vi.spyOn(logger, 'error').mockImplementation(() => {});

let w: World6;
beforeAll(async () => {
  w = await setup6();
});
afterAll(() => w.test.dispose());

const state = async (publicId: string) =>
  (await w.test.db.prepare('SELECT moderation_state AS s FROM issues WHERE public_id = ?').bind(publicId).first<{ s: string }>())!.s;
const flagBy = async (publicId: string, count: number) => {
  for (let i = 0; i < count; i++) expect((await flag(w, await w.student(), publicId)).status).toBe(201);
};
const queue = async () => (await (await call(w.env, w.admin.token, 'GET', '/api/admin/moderation')).json()) as ModerationQueue;

describe('flagging', () => {
  it('hides media only at three distinct people, and refuses a second flag from one person', async () => {
    const { publicId } = await water(w);
    const first = await w.student();
    expect((await flag(w, first, publicId, 'INAPPROPRIATE', 'Shows a face')).status).toBe(201);
    const again = await flag(w, first, publicId);
    expect(again.status).toBe(409);
    expect(await again.text()).toContain('already flagged');
    expect((await detail(w, publicId, first.token)).viewer?.hasFlagged).toBe(true);

    await flagBy(publicId, 1);
    expect(await state(publicId)).toBe('published');
    const third = await flag(w, await w.student(), publicId, 'PRIVATE_SPACE');
    expect(await third.json()).toEqual({ moderationState: 'flagged' });

    const seen = await detail(w, publicId);
    expect(seen.moderationState).toBe('flagged');
    expect(seen.history.at(-1)).toMatchObject({ eventType: 'MODERATED', actorLabel: 'Community flags' });
    // The complaint itself stays on the map.
    const map = await (await call(w.env, null, 'GET', '/api/issues/map')).text();
    expect(map).toContain(publicId);

    const item = (await queue()).items.find((i) => i.publicId === publicId)!;
    expect(item).toMatchObject({ moderationState: 'flagged', flagCount: 3, reasons: { INAPPROPRIATE: 1, SPAM: 1, PRIVATE_SPACE: 1 }, notes: ['Shows a face'] });
    expect(item.evidence.length).toBe(1);
  });

  it('stores no user id and a pseudonym unrelated to the voter pseudonym', async () => {
    const { results } = await w.test.db.prepare('SELECT * FROM issue_flags').all<Record<string, unknown>>();
    const columns = Object.keys(results[0]!);
    expect(columns).not.toContain('user_id');
    const shared = await w.test.db.prepare('SELECT count(*) AS n FROM issue_flags f JOIN issue_reports r ON r.reporter_hmac = f.reporter_hmac').first<{ n: number }>();
    expect(shared!.n).toBe(0);
  });

  it('needs sign-in, a known reason and a moderator for the queue', async () => {
    const { publicId } = await water(w);
    expect((await call(w.env, null, 'POST', `/api/issues/${publicId}/flag`, { json: { reason: 'SPAM' } })).status).toBe(401);
    expect((await flag(w, await w.student(), publicId, 'BORING')).status).toBe(422);
    expect((await call(w.env, w.resolver.token, 'GET', '/api/admin/moderation')).status).toBe(403);
    expect((await moderate(w, w.resolver.token, publicId, { action: 'reject', reasonCode: 'SPAM' })).status).toBe(403);
  });
});

describe('review decisions', () => {
  it('restores, and only new flags count towards hiding again', async () => {
    const { publicId } = await water(w);
    await flagBy(publicId, 3);
    expect((await moderate(w, w.admin.token, publicId, { action: 'restore' })).status).toBe(200);
    expect(await state(publicId)).toBe('published');
    await flagBy(publicId, 2);
    expect(await state(publicId)).toBe('published');
    expect((await moderate(w, w.admin.token, publicId, { action: 'restore' })).status).toBe(200);
    expect((await moderate(w, w.admin.token, publicId, { action: 'restore' })).status).toBe(409);
  });

  it('rejects with a reason code: archived, hidden from the public, media taken down, history kept', async () => {
    const { publicId } = await water(w);
    const url = (await detail(w, publicId)).evidence[0]!.url;
    expect((await call(w.env, null, 'GET', url)).status).toBe(200);
    expect((await moderate(w, w.admin.token, publicId, { action: 'reject' })).status).toBe(422);
    expect((await moderate(w, w.admin.token, publicId, { action: 'reject', reasonCode: 'SPAM', note: 'Advert' })).status).toBe(200);

    expect(await issueRow(w.test.db, publicId)).toMatchObject({ status: 'Archived', archive_reason: 'SPAM' });
    expect((await call(w.env, null, 'GET', `/api/issues/${publicId}`)).status).toBe(404);
    expect((await call(w.env, null, 'GET', url)).status).toBe(404);
    expect((await detail(w, publicId, w.admin.token)).history.at(-1)!.note).toBe('Rejected. Reason: SPAM. Advert');
    await expect(w.test.db.prepare('DELETE FROM moderation_actions').run()).rejects.toThrow(/append-only/);
  });
});

describe('suspension', () => {
  const suspend = (publicId: string, token = w.admin.token) => moderate(w, token, publicId, { action: 'suspend', days: 3, note: 'Repeated spam' });
  const writes = async (user: TestUser, publicId: string) => [
    (await call(w.env, user.token, 'POST', '/api/issues', { json: report() })).status,
    (await corroborate(w, user, publicId)).status,
    (await flag(w, user, publicId)).status,
    (await call(w.env, user.token, 'POST', '/api/uploads/presign', { json: { filename: 'a', contentType: 'image/webp', bytes: 60, phase: 'BEFORE' } })).status,
  ];

  it('blocks every write with 403 on the existing token, but not reads', async () => {
    const { publicId, student } = await water(w);
    const other = await water(w);
    expect((await suspend(publicId)).status).toBe(200);
    expect(await writes(student, other.publicId)).toEqual([403, 403, 403, 403]);
    expect((await call(w.env, student.token, 'GET', '/api/my-reports')).status).toBe(200);

    await w.test.db.prepare('UPDATE users SET is_suspended_until = ? WHERE id = ?').bind(Date.now() - 1000, student.id).run();
    expect((await corroborate(w, student, other.publicId)).status).toBe(201);
  });

  it('never opens identity escrow, and never suspends a moderator', async () => {
    const anonymous = await fileIssue(w.env, await w.student(), { isPseudonymous: true });
    const res = await suspend(anonymous);
    expect(res.status).toBe(409);
    expect(await res.text()).toContain('anonymous');
    const mine = await fileIssue(w.env, w.admin);
    expect((await suspend(mine)).status).toBe(403);
  });
});
