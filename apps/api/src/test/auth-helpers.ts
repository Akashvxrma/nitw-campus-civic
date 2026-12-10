// Shared fixtures for auth tests: a local Google-like signer and a stubbed fetch for JWKS + Turnstile.
import { Jwt } from 'hono/utils/jwt';
import { vi } from 'vitest';
import { GOOGLE_JWKS_URL } from '../features/auth/google';
import { TURNSTILE_URL } from '../features/auth/turnstile';
import { testSecrets } from './env';

export const ORIGIN = 'http://localhost:5173';

export async function googleSigner() {
  const pair = (await crypto.subtle.generateKey(
    { name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' },
    true,
    ['sign', 'verify'],
  )) as CryptoKeyPair;
  const meta = { kid: 'test-kid', alg: 'RS256' };
  const privateJwk = { ...(await crypto.subtle.exportKey('jwk', pair.privateKey)), ...meta };
  const publicJwk = { ...(await crypto.subtle.exportKey('jwk', pair.publicKey)), ...meta };

  vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    if (url === GOOGLE_JWKS_URL) return Response.json({ keys: [publicJwk] });
    if (url === TURNSTILE_URL) return Response.json({ success: (init?.body as FormData).get('response') === 'human' });
    throw new Error(`unexpected fetch ${url}`);
  });

  return (claims: Record<string, unknown>) => {
    const now = Math.floor(Date.now() / 1000);
    return Jwt.sign(
      { iss: 'https://accounts.google.com', aud: testSecrets.GOOGLE_CLIENT_ID, iat: now, exp: now + 300, email_verified: true, ...claims },
      privateJwk,
    );
  };
}

export const refreshCookie = (res: Response) => /nitw_rt=([^;]*)/.exec(res.headers.get('set-cookie') ?? '')?.[1] ?? '';

export const post = (path: string, init: { json?: unknown; cookie?: string; origin?: string } = {}) =>
  new Request(`http://api.test${path}`, {
    method: 'POST',
    headers: {
      Origin: init.origin ?? ORIGIN,
      ...(init.json === undefined ? {} : { 'Content-Type': 'application/json' }),
      ...(init.cookie ? { Cookie: `nitw_rt=${init.cookie}` } : {}),
    },
    body: init.json === undefined ? undefined : JSON.stringify(init.json),
  });
