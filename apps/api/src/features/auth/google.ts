import { Jwt } from 'hono/utils/jwt';
import { ALLOWED_EMAIL_DOMAINS, ForbiddenError, UnauthorizedError } from '@nitw/shared';
import { z } from 'zod';

export const GOOGLE_JWKS_URL = 'https://www.googleapis.com/oauth2/v3/certs';
type Jwk = JsonWebKey & { kid?: string };

const claimsSchema = z.object({
  email: z.email(),
  email_verified: z.literal(true),
  hd: z.enum(ALLOWED_EMAIL_DOMAINS),
  name: z.string().max(120).optional(),
});
export type GoogleIdentity = { email: string; domain: (typeof ALLOWED_EMAIL_DOMAINS)[number]; name: string | null };

const CACHE_MS = 60 * 60_000;
/** Forced refetches are throttled, so a stream of tokens with made-up kids cannot hammer Google. */
const FORCE_GAP_MS = 60_000;

// Per-isolate cache; Google rotates keys roughly daily and publishes them well ahead.
let cache: { keys: Jwk[]; expires: number } | null = null;
let lastForced = 0;

async function googleKeys(force = false): Promise<Jwk[]> {
  if (!force && cache && cache.expires > Date.now()) return cache.keys;
  const res = await fetch(GOOGLE_JWKS_URL);
  if (!res.ok) throw new Error(`Google JWKS fetch failed: ${res.status}`);
  const body = (await res.json()) as { keys?: Jwk[] };
  if (!Array.isArray(body.keys)) throw new Error('Google JWKS response has no keys');
  cache = { keys: body.keys, expires: Date.now() + CACHE_MS };
  return cache.keys;
}

/** The unverified header's kid, only to pick a key set; the signature check still decides everything. */
function headerKid(token: string): string | null {
  try {
    const header = JSON.parse(atob((token.split('.')[0] ?? '').replace(/-/g, '+').replace(/_/g, '/'))) as { kid?: unknown };
    return typeof header.kid === 'string' ? header.kid : null;
  } catch {
    return null;
  }
}

/** Cached keys, refetched once when the token names a kid we have not seen (Google key rotation). */
async function keysFor(token: string): Promise<Jwk[]> {
  const keys = await googleKeys();
  const kid = headerKid(token);
  if (!kid || keys.some((k) => k.kid === kid) || Date.now() - lastForced < FORCE_GAP_MS) return keys;
  lastForced = Date.now();
  return googleKeys(true);
}

/** Signature (JWKS, RS256), iss, aud, exp, then NITW-only domain rules. */
export async function verifyGoogleIdToken(idToken: string, clientId: string): Promise<GoogleIdentity> {
  const keys = await keysFor(idToken);
  let payload: unknown;
  try {
    payload = await Jwt.verifyWithJwks(idToken, {
      keys,
      allowedAlgorithms: ['RS256'],
      verification: { iss: /^(https:\/\/)?accounts\.google\.com$/, aud: clientId },
    });
  } catch {
    throw new UnauthorizedError('Invalid Google sign-in token');
  }
  const claims = claimsSchema.safeParse(payload);
  if (!claims.success) throw new ForbiddenError('Sign in with a verified @nitw.ac.in or @student.nitw.ac.in account');
  const { email, hd, name } = claims.data;
  // hd and the address must agree; a token for user@gmail.com with a forged hd cannot pass.
  if (!email.toLowerCase().endsWith(`@${hd}`)) throw new ForbiddenError('Email domain does not match');
  return { email: email.toLowerCase(), domain: hd, name: name ?? null };
}
