// Phase A3: keyed email hash (with the legacy upgrade) and JWKS refresh on an unknown kid.
import { Jwt } from 'hono/utils/jwt';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { app } from '../app';
import { GOOGLE_JWKS_URL } from '../features/auth/google';
import { emailHash, sha256Hex } from '../shared/escrow';
import { logger } from '../shared/logger';
import { post } from './auth-helpers';
import { createTestDb } from './d1';
import { testSecrets } from './env';
import { makeEnv, row } from './lifecycle-helpers';

vi.spyOn(logger, 'info').mockImplementation(() => {});
vi.spyOn(logger, 'error').mockImplementation(() => {});

let test: Awaited<ReturnType<typeof createTestDb>>;
let env: ReturnType<typeof makeEnv>;

type Key = { kid: string; privateJwk: JsonWebKey; publicJwk: JsonWebKey };
async function rsaKey(kid: string): Promise<Key> {
  const pair = (await crypto.subtle.generateKey(
    { name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' },
    true,
    ['sign', 'verify'],
  )) as CryptoKeyPair;
  const meta = { kid, alg: 'RS256' };
  return { kid, privateJwk: { ...(await crypto.subtle.exportKey('jwk', pair.privateKey)), ...meta }, publicJwk: { ...(await crypto.subtle.exportKey('jwk', pair.publicKey)), ...meta } };
}

/** Google's JWKS as the test controls it: what is published now, and how often it was fetched. */
const published: JsonWebKey[] = [];
let jwksFetches = 0;
const idToken = (key: Key, email: string) => {
  const now = Math.floor(Date.now() / 1000);
  return Jwt.sign(
    { iss: 'https://accounts.google.com', aud: testSecrets.GOOGLE_CLIENT_ID, iat: now, exp: now + 300, email_verified: true, email, hd: email.split('@')[1] },
    key.privateJwk,
  );
};
const login = async (token: string) => app.request(post('/api/auth/google', { json: { idToken: token } }), {}, env);

let keyA: Key;
let keyB: Key;
beforeAll(async () => {
  test = await createTestDb();
  env = makeEnv(test.db);
  [keyA, keyB] = await Promise.all([rsaKey('kid-a'), rsaKey('kid-b')]);
  published.push(keyA.publicJwk);
  vi.stubGlobal('fetch', async (input: RequestInfo | URL) => {
    if (String(input) !== GOOGLE_JWKS_URL) throw new Error(`unexpected fetch ${String(input)}`);
    jwksFetches++;
    return Response.json({ keys: [...published] });
  });
});
afterAll(() => {
  vi.unstubAllGlobals();
  return test.dispose();
});

describe('Google JWKS rotation', () => {
  it('refetches once when a token names a kid the cache does not have', async () => {
    expect((await login(await idToken(keyA, 'ab21cs001@student.nitw.ac.in'))).status).toBe(200);
    expect(jwksFetches).toBe(1);
    published.push(keyB.publicJwk); // Google rotates in kid-b; our cached set is now stale
    expect((await login(await idToken(keyB, 'ab21cs002@student.nitw.ac.in'))).status).toBe(200);
    expect(jwksFetches).toBe(2);
    // Cached again: no fetch for a known kid.
    expect((await login(await idToken(keyB, 'ab21cs002@student.nitw.ac.in'))).status).toBe(200);
    expect(jwksFetches).toBe(2);
  });

  it('throttles forced refetches, so made-up kids cannot hammer Google', async () => {
    const rogue = await rsaKey('kid-rogue');
    expect((await login(await idToken(rogue, 'ab21cs003@student.nitw.ac.in'))).status).toBe(401);
    expect((await login(await idToken(rogue, 'ab21cs003@student.nitw.ac.in'))).status).toBe(401);
    expect(jwksFetches).toBe(2); // within 60 s of the last forced refresh
  });
});

describe('keyed email hash', () => {
  it('stores HMAC-SHA256 under an HKDF subkey, never the plain digest', async () => {
    const email = 'ab21cs004@student.nitw.ac.in';
    const res = await login(await idToken(keyA, email));
    const { user } = (await res.json()) as { user: { id: string } };
    const stored = await row<{ email_hash: string }>(test.db, 'SELECT email_hash FROM users WHERE id = ?', user.id);
    expect(stored!.email_hash).toBe(await emailHash(email, testSecrets.ESCROW_ENCRYPTION_KEY));
    expect(stored!.email_hash).not.toBe(await sha256Hex(email));
  });

  it('re-keys a legacy SHA-256 row on sign-in, keeping its id, role and scope', async () => {
    const email = 'warden.mhost@nitw.ac.in';
    const id = crypto.randomUUID();
    await test.db
      .prepare("INSERT INTO users (id, email_domain, email_hash, display_name, role, assigned_zone_ids, assigned_categories, created_at) VALUES (?, 'nitw.ac.in', ?, 'Warden', 'RESOLVER', '[\"MHOST\"]', '[\"WATER_SUPPLY\"]', 0)")
      .bind(id, await sha256Hex(email))
      .run();
    const res = await login(await idToken(keyA, email));
    const body = (await res.json()) as { user: { id: string; role: string; assignedZoneIds: string[] } };
    expect(body.user).toMatchObject({ id, role: 'RESOLVER', assignedZoneIds: ['MHOST'] });
    const stored = await row<{ email_hash: string }>(test.db, 'SELECT email_hash FROM users WHERE id = ?', id);
    expect(stored!.email_hash).toBe(await emailHash(email, testSecrets.ESCROW_ENCRYPTION_KEY));
    expect(await row(test.db, 'SELECT id FROM users WHERE email_hash = ?', await sha256Hex(email))).toBeNull();
  });
});
