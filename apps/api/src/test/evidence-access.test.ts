// Phase A2: byte ranges for <video> (iOS Safari) and signed links for private campus mode.
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { seedSpatial } from '../features/spatial/seed';
import { loadConfig } from '../shared/config';
import { logger } from '../shared/logger';
import { signedEvidencePath } from '../shared/media-url';
import { createTestDb } from './d1';
import { testSecrets } from './env';
import { fileIssue, makeEnv, makeUser, type TestUser } from './lifecycle-helpers';
import { call, FILES, upload } from './report-helpers';

vi.spyOn(logger, 'info').mockImplementation(() => {});
vi.spyOn(logger, 'error').mockImplementation(() => {});

let test: Awaited<ReturnType<typeof createTestDb>>;
let pub: ReturnType<typeof makeEnv>;
let priv: ReturnType<typeof makeEnv>;
let user: TestUser;
let key: string;
const size = FILES.mp4.length;
const get = (env: ReturnType<typeof makeEnv>, path: string, headers: Record<string, string> = {}, token: string | null = null) => call(env, token, 'GET', path, { headers });
const bytes = async (res: Response) => new Uint8Array(await res.arrayBuffer());

beforeAll(async () => {
  test = await createTestDb();
  await seedSpatial(test.db, 'test');
  pub = makeEnv(test.db);
  priv = makeEnv(test.db, { PUBLIC_READ_ENABLED: 'false' });
  user = await makeUser(pub, 'STUDENT');
  key = (await upload(pub, user.token, 'video/mp4', FILES.mp4)).storageKey;
});
afterAll(() => test.dispose());

describe('GET /api/public/evidence/:key byte ranges', () => {
  it('advertises ranges on a full 200', async () => {
    const res = await get(pub, `/api/public/evidence/${key}`);
    expect(res.status).toBe(200);
    expect(res.headers.get('Accept-Ranges')).toBe('bytes');
    expect(res.headers.get('Content-Length')).toBe(String(size));
  });

  it.each([
    ['bytes=0-1', 0, 2],
    ['bytes=4-11', 4, 8],
    ['bytes=-10', size - 10, 10],
    [`bytes=${size - 2}-`, size - 2, 2],
    [`bytes=10-${size + 500}`, 10, size - 10],
  ])('%s -> 206 with the exact slice', async (range, offset, length) => {
    const res = await get(pub, `/api/public/evidence/${key}`, { Range: range });
    expect(res.status).toBe(206);
    expect(res.headers.get('Content-Range')).toBe(`bytes ${offset}-${offset + length - 1}/${size}`);
    expect(res.headers.get('Content-Length')).toBe(String(length));
    expect([...(await bytes(res))]).toEqual([...FILES.mp4.slice(offset, offset + length)]);
  });

  it('answers 416 for a range past the end, and ignores malformed or multi-ranges', async () => {
    const res = await get(pub, `/api/public/evidence/${key}`, { Range: `bytes=${size}-` });
    expect(res.status).toBe(416);
    expect(res.headers.get('Content-Range')).toBe(`bytes */${size}`);
    expect((await get(pub, `/api/public/evidence/${key}`, { Range: 'bytes=0-1,4-5' })).status).toBe(200);
    expect((await get(pub, `/api/public/evidence/${key}`, { Range: 'items=0-1' })).status).toBe(200);
  });
});

describe('GET /api/public/evidence/:key revalidation', () => {
  const path = () => `/api/public/evidence/${key}`;

  it('answers 304 without a body when the ETag still matches', async () => {
    const etag = (await get(pub, path())).headers.get('ETag')!;
    for (const header of [etag, `W/${etag}`, `"other", ${etag}`, '*']) {
      const res = await get(pub, path(), { 'If-None-Match': header, Range: 'bytes=0-1' });
      expect(res.status).toBe(304);
      expect(res.headers.get('ETag')).toBe(etag);
      expect(res.headers.get('Cache-Control')).toBe('public, max-age=3600');
      expect((await bytes(res)).length).toBe(0);
    }
    expect((await get(pub, path(), { 'If-None-Match': '"other"' })).status).toBe(200);
    expect((await get(pub, path(), { 'If-None-Match': '"other"', Range: 'bytes=0-1' })).status).toBe(206);
  });

  it('checks access, takedown and scan copies first', async () => {
    const any = { 'If-None-Match': '*' };
    expect((await get(priv, path(), any)).status).toBe(401);
    const rejected = (await upload(pub, user.token, 'image/webp', FILES.webp)).storageKey;
    const publicId = await fileIssue(pub, user, { title: 'Taken down', media: [{ storageKey: rejected }] });
    expect((await get(pub, `/api/public/evidence/${rejected}`, any)).status).toBe(304);
    await test.db.prepare("UPDATE issues SET moderation_state = 'rejected' WHERE public_id = ?").bind(publicId).run();
    expect((await get(pub, `/api/public/evidence/${rejected}`, any)).status).toBe(404);
    const scan = `${crypto.randomUUID()}.webp`;
    await testSecrets.MEDIA_BUCKET.put(scan, FILES.webp, { customMetadata: { phase: 'AI_SCAN' } });
    expect((await get(pub, `/api/public/evidence/${scan}`, any)).status).toBe(404);
  });
});

describe('private campus mode (PUBLIC_READ_ENABLED=false)', () => {
  it('needs a sign-in or a signed link', async () => {
    expect((await get(priv, `/api/public/evidence/${key}`)).status).toBe(401);
    expect((await get(priv, `/api/public/evidence/${key}`, {}, user.token)).status).toBe(200);
    const signed = await signedEvidencePath(loadConfig(priv), key);
    expect(signed).toMatch(/\?exp=\d+&sig=[A-Za-z0-9_-]{43}$/);
    expect((await get(priv, signed)).status).toBe(200);
    const ranged = await get(priv, signed, { Range: 'bytes=0-1' });
    expect(ranged.status).toBe(206);
    expect(ranged.headers.get('Cache-Control')).toBe('private, max-age=900');
  });

  it('rejects forged, expired, over-long and moved signatures with 403', async () => {
    const config = loadConfig(priv);
    const signed = await signedEvidencePath(config, key);
    const sig = signed.split('sig=')[1]!;
    const forged = signed.replace(`sig=${sig}`, `sig=${(sig[0] === 'A' ? 'B' : 'A') + sig.slice(1)}`);
    const expired = await signedEvidencePath(config, key, Date.now() - 3600_000);
    const tooLong = await signedEvidencePath(config, key, Date.now() + 24 * 3600_000);
    const other = (await upload(pub, user.token, 'image/webp', FILES.webp)).storageKey;
    const moved = signed.replace(key, other);
    for (const path of [forged, expired, tooLong, moved, `/api/public/evidence/${key}?exp=1&sig=x`, `/api/public/evidence/${key}?sig=${sig}`]) {
      const res = await get(priv, path);
      expect(res.status, path).toBe(403);
    }
  });

  it('mints signed links on issue reads, which load without a token', async () => {
    const { storageKey } = await upload(pub, user.token, 'image/webp', FILES.webp);
    const created = await call(priv, user.token, 'POST', '/api/issues', {
      json: { draftId: crypto.randomUUID(), point: [79.5321547, 17.9822566], category: 'ROAD_PATHWAY', title: 'Pothole', description: '', severity: 'low', isPseudonymous: false, floorLevel: null, roomLabel: '', landmarkNote: '', media: [{ storageKey }] },
    });
    expect(created.status).toBe(201);
    const { publicId, evidence } = (await created.json()) as { publicId: string; evidence: string[] };
    expect(evidence[0]).toMatch(/\?exp=\d+&sig=/);
    const detail = (await (await call(priv, user.token, 'GET', `/api/issues/${publicId}`)).json()) as { evidence: { url: string; phase: string }[] };
    expect(detail.evidence[0]!.phase).toBe('BEFORE');
    expect((await get(priv, detail.evidence[0]!.url)).status).toBe(200); // the <img> case: no Authorization header
    // Public mode hands out plain, cacheable paths.
    const open = (await (await call(pub, null, 'GET', `/api/issues/${await fileIssue(pub, user, { title: 'Open read', category: 'ELECTRICAL_LIGHTING' })}`)).json()) as { evidence: { url: string }[] };
    expect(open.evidence[0]!.url).not.toContain('sig=');
  });
});
