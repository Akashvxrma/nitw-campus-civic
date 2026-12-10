// FR-17: privacy gate, daily limit, timeout degradation, ai_analyses bookkeeping and fail-closed config.
import { AI_TIMEOUT_MS, type AnalyzeResult } from '@nitw/shared';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { seedSpatial } from '../features/spatial/seed';
import { logger } from '../shared/logger';
import { createTestDb } from './d1';
import { fileIssue, issueRow, makeEnv, makeUser, row, type TestUser } from './lifecycle-helpers';
import { call, FILES, report, upload, type Env } from './report-helpers';

vi.spyOn(logger, 'info').mockImplementation(() => {});
vi.spyOn(logger, 'error').mockImplementation(() => {});

let test: Awaited<ReturnType<typeof createTestDb>>;
let env: Env;
beforeAll(async () => {
  test = await createTestDb();
  env = makeEnv(test.db);
  await seedSpatial(test.db, 'test');
});
afterAll(() => test.dispose());
afterEach(() => {
  vi.unstubAllGlobals();
  vi.mocked(AbortSignal.timeout).mockRestore?.();
});

/** A JPEG header declaring this size, enough for the sniffer, the scrubber and the dimension check. */
function jpeg(width: number, height: number): Uint8Array {
  const size = (n: number) => [n >> 8, n & 0xff];
  return new Uint8Array([0xff, 0xd8, 0xff, 0xc0, 0, 17, 8, ...size(height), ...size(width), 3, 1, 0x22, 0, 2, 0x11, 1, 3, 0x11, 1, 0xff, 0xda, ...new Array<number>(40).fill(1)]);
}

async function frame(user: TestUser, { redacted = true, size = [720, 540], e = env } = {}): Promise<string> {
  const body = jpeg(size[0]!, size[1]!);
  const presign = await call(e, user.token, 'POST', '/api/uploads/presign', { json: { filename: 'f', contentType: 'image/jpeg', bytes: body.length, phase: 'AI_SCAN', redacted } });
  const signed = (await presign.json()) as { token: string; storageKey: string };
  expect((await call(e, user.token, 'PUT', '/api/uploads/object', { body, headers: { 'X-Upload-Token': signed.token } })).status).toBe(201);
  return signed.storageKey;
}

const analyze = (user: TestUser, storageKeys: string[], e = env) => call(e, user.token, 'POST', '/api/ai/analyze-media', { json: { storageKeys } });
const suggestion = async (res: Response) => {
  expect(res.status).toBe(200);
  const body = (await res.json()) as AnalyzeResult;
  if (body.status !== 'suggestion') throw new Error(`expected a suggestion, got ${body.reason}`);
  return body;
};
const bucket = () => env.MEDIA_BUCKET as unknown as { objects: Map<string, unknown> };
type Analysis = { issue_id: string | null; evidence_media_id: string | null; owner_tag: string | null; model_name: string; suggested_category: string; suggested_severity: string; confidence: number; bboxes_json: string; user_accepted: number | null };
const stored = (id: string) => row<Analysis>(test.db, 'SELECT * FROM ai_analyses WHERE id = ?', id);

describe('privacy gate', () => {
  it('refuses an unredacted draft frame with 422 and deletes the copy', async () => {
    const user = await makeUser(env, 'STUDENT');
    const key = await frame(user, { redacted: false });
    const res = await analyze(user, [key]);
    expect(res.status).toBe(422);
    expect(await res.text()).toContain('redacted');
    expect(bucket().objects.has(key)).toBe(false);
  });

  it('refuses filed evidence whose redacted_client_side is false, such as video', async () => {
    const user = await makeUser(env, 'STUDENT');
    const video = await upload(env, user.token, 'video/mp4', FILES.mp4);
    await fileIssue(env, user, { category: 'WATER_SUPPLY', media: [{ storageKey: video.storageKey }] });
    expect((await analyze(user, [video.storageKey])).status).toBe(422);

    const photo = await upload(env, user.token, 'image/jpeg', jpeg(640, 480));
    await fileIssue(env, user, { category: 'WATER_SUPPLY', media: [{ storageKey: photo.storageKey }] });
    await test.db.prepare('UPDATE evidence_media SET redacted_client_side = 0 WHERE storage_key = ?').bind(photo.storageKey).run();
    expect((await analyze(user, [photo.storageKey])).status).toBe(422);
    expect(bucket().objects.has(photo.storageKey)).toBe(true); // evidence is never deleted
  });

  it('refuses another account’s frame, an oversized frame and more than six frames', async () => {
    const [owner, other] = [await makeUser(env, 'STUDENT'), await makeUser(env, 'STUDENT')];
    expect((await analyze(other, [await frame(owner)])).status).toBe(422);
    expect((await analyze(owner, [await frame(owner, { size: [1280, 720] })])).status).toBe(422);
    const keys = Array.from({ length: 7 }, () => `${crypto.randomUUID()}.jpg`);
    expect((await analyze(owner, keys)).status).toBe(422);
  });

  it('never serves a scan copy, never attaches it as evidence, and needs sign-in', async () => {
    const user = await makeUser(env, 'STUDENT');
    const key = await frame(user);
    expect((await call(env, user.token, 'GET', `/api/public/evidence/${key}`)).status).toBe(404);
    const filed = await call(env, user.token, 'POST', '/api/issues', { json: report({ category: 'WATER_SUPPLY', media: [{ storageKey: key }] }) });
    expect(filed.status).toBe(422);
    expect((await call(env, null, 'POST', '/api/ai/analyze-media', { json: { storageKeys: [key] } })).status).toBe(401);
  });
});

describe('ai_analyses', () => {
  it('saves the suggestion, then records acceptance on submit and drops the owner tag', async () => {
    const user = await makeUser(env, 'STUDENT');
    const key = await frame(user);
    const result = await suggestion(await analyze(user, [key]));
    expect(result).toMatchObject({ level: 'review', model: 'stub-v1' });
    expect(bucket().objects.has(key)).toBe(false);
    const saved = await stored(result.analysisId);
    expect(saved).toMatchObject({ issue_id: null, model_name: 'stub-v1', suggested_category: 'ROAD_PATHWAY', suggested_severity: 'medium', confidence: 0.62, user_accepted: null });
    expect(saved!.owner_tag).toBeTruthy();
    expect(JSON.parse(saved!.bboxes_json)[0].box_2d).toHaveLength(4);

    const publicId = await fileIssue(env, user, { category: 'ROAD_PATHWAY', isPseudonymous: true, aiAnalysisId: result.analysisId });
    const linked = await stored(result.analysisId);
    expect(linked).toMatchObject({ issue_id: (await issueRow(test.db, publicId))!.id, user_accepted: 1, owner_tag: null });
    expect(linked!.evidence_media_id).toBeTruthy();
  });

  it('records an override as not accepted, and ignores someone else’s analysis id', async () => {
    const [owner, other] = [await makeUser(env, 'STUDENT'), await makeUser(env, 'STUDENT')];
    const mine = await suggestion(await analyze(owner, [await frame(owner)]));
    await fileIssue(env, other, { category: 'ROAD_PATHWAY', aiAnalysisId: mine.analysisId });
    expect(await stored(mine.analysisId)).toMatchObject({ issue_id: null, user_accepted: null });
    await fileIssue(env, owner, { category: 'WATER_SUPPLY', aiAnalysisId: mine.analysisId });
    expect(await stored(mine.analysisId)).toMatchObject({ user_accepted: 0 });
  });
});

it('allows 10 scans per user per 24 h, then answers 429', async () => {
  const user = await makeUser(env, 'STUDENT');
  for (let i = 0; i < 10; i++) expect((await analyze(user, [await frame(user)])).status).toBe(200);
  expect((await analyze(user, [await frame(user)])).status).toBe(429);
});

describe('Gemini adapter', () => {
  const gemini = () => ({ ...env, AI_PROVIDER: 'gemini', GEMINI_API_KEY: 'test-key' });
  const reply = (value: unknown) => new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(value) }] } }] }), { status: 200 });

  it('gives up after 6 s and degrades to manual selection without saving a row', async () => {
    const real = AbortSignal.timeout.bind(AbortSignal);
    const timeout = vi.spyOn(AbortSignal, 'timeout').mockImplementation(() => real(25));
    vi.stubGlobal('fetch', vi.fn((_url: string, init: RequestInit) => new Promise((_, reject) => init.signal!.addEventListener('abort', () => reject(init.signal!.reason)))));
    const user = await makeUser(env, 'STUDENT');
    const before = await row<{ n: number }>(test.db, 'SELECT count(*) AS n FROM ai_analyses');
    const res = await analyze(user, [await frame(user)], gemini());
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: 'manual', reason: 'timeout' });
    expect(timeout).toHaveBeenCalledWith(AI_TIMEOUT_MS);
    expect(AI_TIMEOUT_MS).toBe(6000);
    expect(await row(test.db, 'SELECT count(*) AS n FROM ai_analyses')).toEqual(before);
  });

  it('sends the key in a header, and discards unsure or malformed answers', async () => {
    const fetched = vi.fn(async () => reply({ category: 'WATER_SUPPLY', severity: 'high', confidence: 0.9, title: 'Burst pipe', boxes: [] }));
    vi.stubGlobal('fetch', fetched);
    const user = await makeUser(env, 'STUDENT');
    expect(await suggestion(await analyze(user, [await frame(user)], gemini()))).toMatchObject({ level: 'high', model: 'gemini-3.8-flash' });
    const [url, init] = fetched.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).not.toContain('test-key');
    expect((init.headers as Record<string, string>)['x-goog-api-key']).toBe('test-key');

    fetched.mockImplementation(async () => reply({ category: 'WATER_SUPPLY', severity: 'low', confidence: 0.3 }));
    expect(await (await analyze(user, [await frame(user)], gemini())).json()).toEqual({ status: 'manual', reason: 'low_confidence' });
    fetched.mockImplementation(async () => reply({ category: 'ALIENS', severity: 'high', confidence: 1 }));
    expect(await (await analyze(user, [await frame(user)], gemini())).json()).toEqual({ status: 'manual', reason: 'failed' });
  });

  it.each([
    ['gemini selected without a key', { AI_PROVIDER: 'gemini' }],
    ['the stub, which would invent findings', { AI_PROVIDER: 'stub' }],
    ['nothing configured', {}],
  ])('fails closed with 503 in production: %s', async (_name, extra) => {
    const user = await makeUser(env, 'STUDENT');
    const production = { ...env, ENVIRONMENT: 'production', ALLOWED_ORIGINS: 'https://civic.nitw.ac.in', DEV_AUTH_BYPASS: 'false', ...extra };
    expect((await analyze(user, [`${crypto.randomUUID()}.jpg`], production)).status).toBe(503);
  });
});
