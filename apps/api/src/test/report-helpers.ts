// Signed-in test client plus tiny media fixtures with real magic bytes.
import type { UserRole } from '@nitw/shared';
import { campusData } from '@nitw/shared/campus';
import { centroid, createSpatialResolver, describeAssets, type Position } from '@nitw/shared/spatial';
import { app } from '../app';
import { post } from './auth-helpers';

export type Env = Record<string, unknown>;

const text = (s: string) => [...s].map((c) => c.charCodeAt(0));
const pad = (head: number[]) => new Uint8Array([...head, ...new Array<number>(48).fill(1)]);

export const FILES = {
  webp: pad([...text('RIFF'), 40, 0, 0, 0, ...text('WEBPVP8 ')]),
  jpeg: pad([0xff, 0xd8, 0xff, 0xdb, 0, 4, 1, 1, 0xff, 0xda]),
  mp4: pad([0, 0, 0, 24, ...text('ftypisom'), 0, 0, 2, 0, ...text('isommp41')]),
  svg: pad(text('<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)">')),
  exe: pad([0x4d, 0x5a, 0x90, 0, 3, 0, 0, 0]),
};

export async function signIn(env: Env, role: UserRole) {
  const res = await app.request(post('/api/auth/dev-login', { json: { role } }), {}, env);
  return (await res.json()) as { accessToken: string; user: { id: string } };
}

/** One request, returned once its `waitUntil` work has settled too, so tests can assert on background sends. */
export async function call(env: Env, token: string | null, method: string, path: string, init: { json?: unknown; body?: Uint8Array; headers?: Record<string, string> } = {}) {
  const background: Promise<unknown>[] = [];
  const res = await app.request(
    path,
    {
      method,
      headers: {
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(init.json ? { 'Content-Type': 'application/json' } : {}),
        ...init.headers,
      },
      body: init.json ? JSON.stringify(init.json) : (init.body as BodyInit | undefined),
    },
    env,
    { waitUntil: (work: Promise<unknown>) => void background.push(work), passThroughOnException: () => {}, props: {} },
  );
  await Promise.all(background);
  return res;
}

export async function upload(env: Env, token: string, contentType: string, body: Uint8Array, phase: 'BEFORE' | 'OBSERVATION' | 'AFTER' = 'BEFORE') {
  const presign = await call(env, token, 'POST', '/api/uploads/presign', { json: { filename: 'x', contentType, bytes: body.length, phase } });
  const signed = (await presign.json()) as { token: string; storageKey: string };
  const put = await call(env, token, 'PUT', '/api/uploads/object', { body, headers: { 'X-Upload-Token': signed.token } });
  return { status: put.status, storageKey: signed.storageKey };
}

const resolver = createSpatialResolver(campusData);
/** Ramaapa Hostel (SRS FR-07), 10 levels. */
export const HOSTEL = centroid(describeAssets(campusData).get('relation/3169451')!.geometry) as Position;
export const hostelSpot = resolver.resolve(HOSTEL);

export const report = (overrides: Record<string, unknown> = {}) => ({
  draftId: crypto.randomUUID(),
  point: HOSTEL,
  category: 'WIFI_NETWORK',
  title: 'Router down in C wing',
  description: '',
  severity: 'medium',
  isPseudonymous: false,
  floorLevel: 2,
  roomLabel: 'C-214',
  landmarkNote: '',
  media: [],
  ...overrides,
});
