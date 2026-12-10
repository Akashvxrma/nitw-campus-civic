// Short-lived signed evidence URLs, so <img>/<video> work in private campus mode without a bearer token.
import { ForbiddenError } from '@nitw/shared';
import type { Config } from './config';
import { subkey } from './escrow';

export const MEDIA_URL_TTL_S = 15 * 60;
const SKEW_S = 60;
const enc = new TextEncoder();
const b64url = (bytes: ArrayBuffer) => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64url = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

const signingKey = (config: Config, usage: 'sign' | 'verify') => subkey(config.ESCROW_ENCRYPTION_KEY, 'media-url', { name: 'HMAC', hash: 'SHA-256' }, [usage]);
/** Bound to the key and expiry, so a signature cannot be moved to another object or extended. */
const message = (storageKey: string, exp: number) => enc.encode(`evidence:${storageKey}:${exp}`);

export const evidencePath = (storageKey: string) => `/api/public/evidence/${storageKey}`;

/** Expiry is floored to the minute so repeated reads return the same URL (browser cache hits). */
export async function signedEvidencePath(config: Config, storageKey: string, now = Date.now()): Promise<string> {
  const exp = Math.floor((now / 1000 + MEDIA_URL_TTL_S) / 60) * 60;
  const sig = await crypto.subtle.sign('HMAC', await signingKey(config, 'sign'), message(storageKey, exp));
  return `${evidencePath(storageKey)}?exp=${exp}&sig=${b64url(sig)}`;
}

/** Plain path when campus reads are public; a signed one otherwise. */
export const mediaUrl = (config: Config, storageKey: string) =>
  config.PUBLIC_READ_ENABLED ? Promise.resolve(evidencePath(storageKey)) : signedEvidencePath(config, storageKey);

/** Throws 403 for a forged, expired, over-long or malformed signature. crypto.subtle.verify is constant-time. */
export async function verifyEvidenceSignature(config: Config, storageKey: string, exp: string, sig: string, now = Date.now()) {
  const expiry = /^\d{1,12}$/.test(exp) ? Number(exp) : NaN;
  const nowS = now / 1000;
  if (!(expiry > nowS) || expiry > nowS + MEDIA_URL_TTL_S + SKEW_S || !/^[A-Za-z0-9_-]{43}$/.test(sig)) {
    throw new ForbiddenError('Media link expired or invalid');
  }
  const ok = await crypto.subtle.verify('HMAC', await signingKey(config, 'verify'), unb64url(sig), message(storageKey, expiry));
  if (!ok) throw new ForbiddenError('Media link expired or invalid');
}
