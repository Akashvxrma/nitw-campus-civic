import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { scrubMetadata } from '../features/uploads/scrub';
import { logger } from '../shared/logger';
import { createTestDb } from './d1';
import { testSecrets } from './env';
import { call, FILES, signIn, upload } from './report-helpers';

vi.spyOn(logger, 'info').mockImplementation(() => {});
vi.spyOn(logger, 'error').mockImplementation(() => {});

let test: Awaited<ReturnType<typeof createTestDb>>;
let token: string;
const env = () => ({ DB: test.db, ENVIRONMENT: 'development', ALLOWED_ORIGINS: 'http://localhost:5173', DEV_AUTH_BYPASS: 'true', PUBLIC_READ_ENABLED: 'true', ...testSecrets });
const presign = (json: Record<string, unknown>, as: string | null = token) =>
  call(env(), as, 'POST', '/api/uploads/presign', { json: { filename: 'a', phase: 'BEFORE', ...json } });

beforeAll(async () => {
  test = await createTestDb();
  token = (await signIn(env(), 'STUDENT')).accessToken;
});
afterAll(() => test.dispose());

describe('presign', () => {
  it('requires sign-in', async () => {
    expect((await presign({ contentType: 'image/webp', bytes: 10 }, null)).status).toBe(401);
  });

  it.each([
    ['image/svg+xml', 100],
    ['image/webp', 5 * 1024 * 1024 + 1],
    ['video/mp4', 15 * 1024 * 1024 + 1],
  ])('rejects %s of %i bytes', async (contentType, bytes) => {
    expect((await presign({ contentType, bytes })).status).toBe(422);
  });
});

describe('PUT magic bytes', () => {
  it.each([
    ['image/webp', FILES.webp],
    ['image/jpeg', FILES.jpeg],
    ['video/mp4', FILES.mp4],
  ])('stores a real %s and serves it back safely', async (type, body) => {
    const { status, storageKey } = await upload(env(), token, type, body);
    expect(status).toBe(201);
    const res = await call(env(), null, 'GET', `/api/public/evidence/${storageKey}`);
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe(type);
    expect(res.headers.get('x-content-type-options')).toBe('nosniff');
    expect(res.headers.get('cross-origin-resource-policy')).toBe('same-site');
    expect(new Uint8Array(await res.arrayBuffer())).toEqual(body);
  });

  it.each([
    ['SVG labelled webp', 'image/webp', FILES.svg],
    ['EXE labelled mp4', 'video/mp4', FILES.exe],
    ['JPEG spoofed as PNG', 'image/png', FILES.jpeg],
  ])('rejects %s', async (_name, type, body) => {
    const { status, storageKey } = await upload(env(), token, type, body);
    expect(status).toBe(422);
    expect((await call(env(), null, 'GET', `/api/public/evidence/${storageKey}`)).status).toBe(404);
  });

  it('rejects a forged token, an access token, and a size that differs from the grant', async () => {
    const put = (header: string, body = FILES.webp) => call(env(), token, 'PUT', '/api/uploads/object', { body, headers: { 'X-Upload-Token': header } });
    expect((await put('nonsense')).status).toBe(401);
    expect((await put(token)).status).toBe(401);
    const grant = (await (await presign({ contentType: 'image/webp', bytes: 20 })).json()) as { token: string };
    expect((await put(grant.token)).status).toBe(422);
  });
});

describe('metadata scrub', () => {
  it('blanks a JPEG EXIF segment without changing the length', () => {
    const exif = [...'Exif\0\0GPS-SECRET'].map((c) => c.charCodeAt(0));
    const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe1, 0, exif.length + 2, ...exif, 0xff, 0xda, 0, 2, 9]);
    const out = scrubMetadata(jpeg.slice(), 'image/jpeg');
    expect(out.length).toBe(jpeg.length);
    expect(String.fromCharCode(...out)).not.toContain('GPS-SECRET');
  });

  it('blanks an MP4 location box nested in moov', () => {
    const box = (type: string, body: number[]) => [0, 0, 0, body.length + 8, ...[...type].map((c) => c.charCodeAt(0)), ...body];
    const secret = [...'+17.98+079.53/'].map((c) => c.charCodeAt(0));
    const out = scrubMetadata(new Uint8Array(box('moov', box('udta', secret))), 'video/mp4');
    expect(String.fromCharCode(...out)).not.toContain('+17.98');
    expect(String.fromCharCode(...out)).toContain('free');
  });

  it('walks past a 64-bit box to reach the location data behind it', () => {
    const bytes = (s: string) => [...s].map((c) => c.charCodeAt(0));
    const mdat = [0, 0, 0, 1, ...bytes('mdat'), 0, 0, 0, 0, 0, 0, 0, 20, 1, 2, 3, 4];
    const udta = [0, 0, 0, 18, ...bytes('udta'), ...bytes('GPS-SECRET')];
    const moov = [0, 0, 0, udta.length + 8, ...bytes('moov'), ...udta];
    expect(String.fromCharCode(...scrubMetadata(new Uint8Array([...mdat, ...moov]), 'video/mp4'))).not.toContain('GPS-SECRET');
  });
});
