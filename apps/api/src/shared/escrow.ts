// SRS 3.2.2: pseudonymous reporting. Web Crypto only, so it runs in Workers and Node alike.
import { ANONYMOUS_AUTHOR } from '@nitw/shared';

const VERSION = 'v1';
const enc = new TextEncoder();
const b64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes));
const unb64 = (s: string) => Uint8Array.from(atob(s), (ch) => ch.charCodeAt(0));
const hex = (buf: ArrayBuffer) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');

export async function sha256Hex(value: string): Promise<string> {
  return hex(await crypto.subtle.digest('SHA-256', enc.encode(value)));
}

/** One master key, independent subkeys (HKDF with distinct labels), so no two purposes share key bytes. */
export async function subkey(masterB64: string, label: string, algorithm: HmacImportParams | AesKeyAlgorithm, usages: KeyUsage[]) {
  const master = await crypto.subtle.importKey('raw', unb64(masterB64), 'HKDF', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(), info: enc.encode(`nitw-civic/${label}/${VERSION}`) },
    master,
    algorithm,
    false,
    usages,
  );
}

/** Stable per-user pseudonym for rate limits and vote dedupe. Not reversible without the key. */
export async function reporterHmac(userId: string, masterB64: string): Promise<string> {
  const key = await subkey(masterB64, 'reporter-hmac', { name: 'HMAC', hash: 'SHA-256' }, ['sign']);
  return hex(await crypto.subtle.sign('HMAC', key, enc.encode(userId)));
}

/**
 * A separate pseudonym per bookkeeping purpose, so rate-limit rows and upload tags
 * cannot be joined to issues.reporter_hmac to unmask a reporter.
 */
export const scopedPseudonym = (scope: 'quota' | 'upload', userId: string, masterB64: string) => reporterHmac(`${scope}:${userId}`, masterB64);

/**
 * issue_reports.reporter_hmac: one pseudonym per (issue, user). A single global HMAC on named rows would map
 * user -> HMAC and unmask every pseudonymous issue; scoped per issue it only dedupes votes on that issue.
 */
export const issueVoterHmac = (userId: string, issueId: string, masterB64: string) => reporterHmac(`issue-voter:${issueId}:${userId}`, masterB64);

/** issue_flags and contact_reports: one pseudonym per target, joinable to neither votes nor other targets. */
export const issueFlagHmac = (userId: string, issueId: string, masterB64: string) => reporterHmac(`issue-flag:${issueId}:${userId}`, masterB64);
export const contactFlagHmac = (userId: string, contactId: string, masterB64: string) => reporterHmac(`contact-flag:${contactId}:${userId}`, masterB64);

/** R2 owner tag, per object: two uploads by one person carry unrelated tags, so bucket metadata links nothing. */
export const uploadOwnerTag = (userId: string, storageKey: string, masterB64: string) =>
  scopedPseudonym('upload', `${userId}:${storageKey}`, masterB64);

/**
 * users.email_hash: keyed, so roll-number addresses (e.g. ab21cs001@student.nitw.ac.in) cannot be
 * enumerated offline from a database copy. Rotating ESCROW_ENCRYPTION_KEY re-keys every lookup.
 */
export async function emailHash(email: string, masterB64: string): Promise<string> {
  const key = await subkey(masterB64, 'email-hash', { name: 'HMAC', hash: 'SHA-256' }, ['sign']);
  return hex(await crypto.subtle.sign('HMAC', key, enc.encode(email.trim().toLowerCase())));
}

const aesKey = (masterB64: string, usage: KeyUsage) => subkey(masterB64, 'identity-escrow', { name: 'AES-GCM', length: 256 }, [usage]);

/** AES-256-GCM, random 96-bit IV. The HMAC is bound as AAD so a ciphertext cannot be moved to another row. */
export async function encryptIdentity(userId: string, hmac: string, masterB64: string): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv, additionalData: enc.encode(hmac) },
    await aesKey(masterB64, 'encrypt'),
    enc.encode(userId),
  );
  return `${VERSION}.${b64(iv)}.${b64(new Uint8Array(ct))}`;
}

/** Only for the dual-custody unmask flow. Throws on tampering or a wrong HMAC. */
export async function decryptIdentity(blob: string, hmac: string, masterB64: string): Promise<string> {
  const [version, iv, ct] = blob.split('.');
  if (version !== VERSION || !iv || !ct) throw new Error('Unsupported escrow format');
  const pt = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: unb64(iv), additionalData: enc.encode(hmac) },
    await aesKey(masterB64, 'decrypt'),
    unb64(ct),
  );
  return new TextDecoder().decode(pt);
}

type PrivateIssueFields = { creatorUserId?: string | null; reporterHmac?: string | null; isPseudonymous: boolean };

/** Public shape: reporter identifiers never leave; pseudonymous issues show only the anonymous label. */
export function toPublicIssue<T extends PrivateIssueFields>(issue: T, authorName: string | null = null) {
  const hidden = new Set(['creatorUserId', 'reporterHmac']);
  const rest = Object.fromEntries(Object.entries(issue).filter(([k]) => !hidden.has(k))) as Omit<T, 'creatorUserId' | 'reporterHmac'>;
  return { ...rest, authorDisplay: issue.isPseudonymous ? ANONYMOUS_AUTHOR : (authorName ?? 'Campus Member') };
}
