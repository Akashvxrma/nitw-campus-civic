// FR-13 canonical merge: what moves, what is counted, and what is refused.
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { logger } from '../shared/logger';
import { fileIssue, insertIssueRow, issueRow } from './lifecycle-helpers';
import { all, noticesFor, water } from './part5-helpers';
import { corroborate, detail, merge, moderate, flag, setup6, type World6 } from './part6-helpers';
import { call } from './report-helpers';

vi.spyOn(logger, 'info').mockImplementation(() => {});
vi.spyOn(logger, 'error').mockImplementation(() => {});

let w: World6;
beforeAll(async () => {
  w = await setup6();
});
afterAll(() => w.test.dispose());

describe('transfer', () => {
  it('moves reports and media, recounts people once, archives the source and links it', async () => {
    const target = await water(w);
    const source = await water(w, { title: 'Dry taps' });
    const both = await w.student();
    expect((await corroborate(w, both, target.publicId)).status).toBe(201);
    expect((await corroborate(w, both, source.publicId)).status).toBe(201);
    const anonymous = await w.student();
    expect((await corroborate(w, anonymous, source.publicId, { isPseudonymous: true })).status).toBe(201);

    const res = await merge(w, w.admin.token, source.publicId, target.publicId);
    expect(res.status).toBe(200);
    // target reporter, source reporter, the person who saw both (once), the anonymous observer.
    expect(await res.json()).toMatchObject({ observationCount: 4 });

    const a = await detail(w, target.publicId);
    expect(a.observationCount).toBe(4);
    expect(a.evidence.length).toBe(2);
    expect(a.reports.length).toBe(5);
    expect(a.history.at(-1)).toMatchObject({ eventType: 'MERGED', note: `${source.publicId} merged into this issue` });

    const b = await detail(w, source.publicId);
    expect(b.mergedIntoPublicId).toBe(target.publicId);
    expect(b).toMatchObject({ status: 'Archived', archiveReason: 'DUPLICATE', evidence: [], reports: [] });
    expect(b.history.at(-1)!.eventType).toBe('MERGED');
    expect((await noticesFor(w, source.student.id)).some((n) => n.title.startsWith('Merged'))).toBe(true);

    // Nobody who already counted can count again, anonymous included.
    for (const person of [both, anonymous, source.student]) expect((await corroborate(w, person, target.publicId)).status).toBe(409);
    expect((await detail(w, target.publicId, anonymous.token)).viewer).toMatchObject({ hasObserved: true, canObserve: false });
    expect((await corroborate(w, both, source.publicId)).status).toBe(409);
  });

  it('counts one anonymous reporter of both issues once', async () => {
    const reporter = await w.student();
    const one = await fileIssue(w.env, reporter, { isPseudonymous: true });
    const two = await fileIssue(w.env, reporter, { isPseudonymous: true });
    expect(await (await merge(w, w.admin.token, two, one)).json()).toMatchObject({ observationCount: 1 });
  });
});

describe('refusals', () => {
  it('is for moderators and two different issues', async () => {
    const a = await water(w);
    const b = await water(w);
    expect((await merge(w, w.resolver.token, a.publicId, b.publicId)).status).toBe(403);
    expect((await merge(w, w.admin.token, a.publicId, a.publicId)).status).toBe(422);
    expect((await merge(w, w.admin.token, a.publicId, 'NITW-INFRA-MHOST-ZZZZZZ')).status).toBe(404);
  });

  it('rejects a circular merge and merging into a merged issue, and keeps chains flat', async () => {
    const [a, b, c] = [await water(w), await water(w), await water(w)];
    expect((await merge(w, w.admin.token, a.publicId, b.publicId)).status).toBe(200);
    const circular = await merge(w, w.admin.token, b.publicId, a.publicId);
    expect(circular.status).toBe(409);
    expect(await circular.text()).toContain('Circular');
    expect((await merge(w, w.admin.token, c.publicId, a.publicId)).status).toBe(409);
    expect((await merge(w, w.admin.token, a.publicId, c.publicId)).status).toBe(409);
    expect((await merge(w, w.admin.token, b.publicId, c.publicId)).status).toBe(200);
    expect((await detail(w, a.publicId)).mergedIntoPublicId).toBe(c.publicId);
    expect((await issueRow(w.test.db, c.publicId))!.observation_count).toBe(3);
  });

  it('needs explicit confirmation across zones', async () => {
    const { publicId } = await water(w);
    const elsewhere = await insertIssueRow(w.test.db, { category: 'WATER_SUPPLY', point: [79.531, 17.983], zone: 'ACAD', snap: 'OPEN_ZONE' });
    const refused = await merge(w, w.admin.token, publicId, elsewhere);
    expect(refused.status).toBe(409);
    expect(await refused.text()).toContain('Cross-zone');
    expect((await issueRow(w.test.db, publicId))!.status).toBe('Open');
    expect((await merge(w, w.admin.token, publicId, elsewhere, { confirmCrossZone: true })).status).toBe(200);
  });

  it('will not carry flagged media across, and writes nothing when refused', async () => {
    const source = await water(w);
    const target = await water(w);
    for (let i = 0; i < 3; i++) await flag(w, await w.student(), source.publicId);
    expect((await merge(w, w.admin.token, source.publicId, target.publicId)).status).toBe(409);
    expect((await detail(w, source.publicId)).evidence.length).toBe(1);
    await moderate(w, w.admin.token, source.publicId, { action: 'restore' });
    expect((await merge(w, w.admin.token, source.publicId, target.publicId)).status).toBe(200);
    const rows = await all<{ action: string }>(w.test.db, "SELECT action FROM moderation_actions WHERE action = 'merge'");
    expect(rows.length).toBeGreaterThan(0);
  });

  it('drops the merged issue from the map', async () => {
    const source = await water(w);
    const target = await water(w);
    await merge(w, w.admin.token, source.publicId, target.publicId);
    const map = await (await call(w.env, null, 'GET', '/api/issues/map')).text();
    expect(map).not.toContain(source.publicId);
    expect(map).toContain(target.publicId);
  });
});
