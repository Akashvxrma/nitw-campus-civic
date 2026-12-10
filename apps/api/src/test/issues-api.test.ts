import { ANONYMOUS_AUTHOR, PUBLIC_ID_PATTERN } from '@nitw/shared';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { seedSpatial } from '../features/spatial/seed';
import { decryptIdentity } from '../shared/escrow';
import { logger } from '../shared/logger';
import { createTestDb } from './d1';
import { testSecrets } from './env';
import { call, FILES, hostelSpot, report, signIn, upload } from './report-helpers';

vi.spyOn(logger, 'info').mockImplementation(() => {});
vi.spyOn(logger, 'error').mockImplementation(() => {});

let test: Awaited<ReturnType<typeof createTestDb>>;
let student: Awaited<ReturnType<typeof signIn>>;
let faculty: Awaited<ReturnType<typeof signIn>>;
const env = () => ({ DB: test.db, ENVIRONMENT: 'development', ALLOWED_ORIGINS: 'http://localhost:5173', DEV_AUTH_BYPASS: 'true', PUBLIC_READ_ENABLED: 'true', ...testSecrets });
const file = (as: string, json: unknown, e: Record<string, unknown> = env()) => call(e, as, 'POST', '/api/issues', { json });
const row = <T>(sql: string, ...args: unknown[]) => test.db.prepare(sql).bind(...args).first<T>();
const created = async (res: Response) => {
  expect(res.status).toBe(201);
  return (await res.json()) as { publicId: string; evidence: string[] };
};

beforeAll(async () => {
  test = await createTestDb();
  await seedSpatial(test.db, 'test');
  student = await signIn(env(), 'STUDENT');
  faculty = await signIn(env(), 'FACULTY_STAFF');
});
afterAll(() => test.dispose());

describe('POST /api/issues', () => {
  it('requires sign-in', async () => {
    expect((await call(env(), null, 'POST', '/api/issues', { json: report() })).status).toBe(401);
  });

  it('rejects a point outside campus', async () => {
    const res = await file(student.accessToken, report({ point: [79.6, 18.05], floorLevel: null }));
    expect(res.status).toBe(422);
    expect(await res.text()).toContain('outside the NITW campus');
  });

  it.each([
    ['a floor the building does not have', { floorLevel: 10 }],
    ['a photo-required category without media', { category: 'WATER_SUPPLY' }],
    ['OTHER with short details', { category: 'OTHER', description: 'too short', media: [] }],
    ['someone else’s or a missing upload', { media: [{ storageKey: `${crypto.randomUUID()}.webp` }] }],
  ])('rejects %s', async (_name, overrides) => {
    expect((await file(student.accessToken, report(overrides))).status).toBe(422);
  });

  it('creates the issue, report, BEFORE evidence and CREATED history together', async () => {
    const { storageKey } = await upload(env(), student.accessToken, 'image/webp', FILES.webp);
    const body = report({ category: 'WATER_SUPPLY', media: [{ storageKey, width: 800, height: 600 }] });
    expect((await file(faculty.accessToken, body)).status).toBe(422); // not the uploader
    const { publicId, evidence } = await created(await file(student.accessToken, body));
    expect(publicId).toMatch(PUBLIC_ID_PATTERN);
    expect(publicId).toContain(`-${hostelSpot.zone_code}-`);
    expect(evidence).toEqual([`/api/public/evidence/${storageKey}`]);
    const joined = await row<Record<string, unknown>>(
      `SELECT i.status, i.creator_user_id, i.osm_anchor, i.room_label, r.kind, e.phase, e.media_type, h.event_type, h.to_status
       FROM issues i JOIN issue_reports r ON r.issue_id = i.id JOIN evidence_media e ON e.issue_id = i.id
       JOIN status_history h ON h.issue_id = i.id WHERE i.public_id = ?`,
      publicId,
    );
    expect(joined).toEqual({
      status: 'Open', creator_user_id: student.user.id, osm_anchor: 'relation/3169451', room_label: 'C-214',
      kind: 'initial_report', phase: 'BEFORE', media_type: 'image/webp', event_type: 'CREATED', to_status: 'Open',
    });
    // Replaying the same draft returns the first issue; the upload cannot back a second one.
    expect((await created(await file(student.accessToken, body))).publicId).toBe(publicId);
    expect((await file(student.accessToken, { ...body, draftId: crypto.randomUUID() })).status).toBe(422);
  });

  it('escrows a pseudonymous reporter and public reads reveal no identity', async () => {
    const { publicId } = await created(await file(faculty.accessToken, report({ isPseudonymous: true, title: 'Hidden reporter' })));
    const issue = await row<{ creator_user_id: string | null; reporter_hmac: string; id: string }>('SELECT * FROM issues WHERE public_id = ?', publicId);
    expect(issue!.creator_user_id).toBeNull();
    const escrow = await row<{ encrypted_user_id: string }>('SELECT * FROM reporter_identity_escrow WHERE reporter_hmac = ?', issue!.reporter_hmac);
    await expect(decryptIdentity(escrow!.encrypted_user_id, issue!.reporter_hmac, testSecrets.ESCROW_ENCRYPTION_KEY)).resolves.toBe(faculty.user.id);
    // Bookkeeping rows use other pseudonyms, so they cannot be joined to the reporter.
    expect(await row('SELECT key FROM rate_limit_hits WHERE instr(key, ?) > 0', issue!.reporter_hmac)).toBeNull();
    const history = await row<{ actor_label: string; actor_role: string | null }>('SELECT * FROM status_history WHERE issue_id = ?', issue!.id);
    expect(history).toMatchObject({ actor_label: ANONYMOUS_AUTHOR, actor_role: null });

    const map = await (await call(env(), null, 'GET', '/api/issues/map?q=hidden')).text();
    expect(map).toContain(publicId);
    for (const secret of [faculty.user.id, issue!.reporter_hmac, 'creatorUserId', 'creator_user_id']) expect(map).not.toContain(secret);
  });

  it('demands a Turnstile token outside the dev bypass', async () => {
    const strict = { ...env(), ENVIRONMENT: 'staging', DEV_AUTH_BYPASS: 'false' };
    expect((await file(student.accessToken, report(), strict)).status).toBe(403);
  });

  it('allows 10 new issues per user per 24h, then 429', async () => {
    const resolver = await signIn(env(), 'RESOLVER');
    for (let i = 0; i < 10; i++) expect((await file(resolver.accessToken, report())).status).toBe(201);
    const res = await file(resolver.accessToken, report());
    expect(res.status).toBe(429);
    expect(await res.text()).toContain('RATE_LIMITED');
    // The window slides: once the first hits are a day old, filing works again.
    await test.db.prepare('UPDATE rate_limit_hits SET at = at - ?').bind(24 * 3600 * 1000).run();
    expect((await file(resolver.accessToken, report())).status).toBe(201);
  });
});
