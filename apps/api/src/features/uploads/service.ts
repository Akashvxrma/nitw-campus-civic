import {
  ConflictError, ForbiddenError, MEDIA_EXTENSIONS, NotFoundError, STORAGE_KEY_PATTERN, ValidationError,
  type AuthUser, type PresignRequest, type UploadedObject,
} from '@nitw/shared';
import type { R2ObjectBody } from '@cloudflare/workers-types';
import type { Config } from '../../shared/config';
import { uploadOwnerTag } from '../../shared/escrow';
import { mediaUrl } from '../../shared/media-url';
import { sniffMediaType } from './inspect';
import { isTakenDown } from './repository';
import { parseRange, type ByteRange } from './range';
import { scrubMetadata } from './scrub';
import { signUploadToken, UPLOAD_TTL_S, verifyUploadToken } from './token';

/** AFTER proof is resolver evidence (FR-15): citizens cannot mint upload slots for it. */
const AFTER_ROLES: readonly AuthUser['role'][] = ['RESOLVER', 'MODERATOR_ADMIN'];

export async function presignUpload(config: Config, user: AuthUser, input: PresignRequest) {
  if (input.phase === 'AFTER' && !AFTER_ROLES.includes(user.role)) throw new ForbiddenError('Only resolvers upload AFTER photos');
  const storageKey = `${crypto.randomUUID()}.${MEDIA_EXTENSIONS[input.contentType]}`;
  const { contentType, bytes, phase, redacted } = input;
  const token = await signUploadToken({ sub: user.id, key: storageKey, contentType, bytes, phase, redacted }, config.JWT_SECRET);
  return { token, storageKey, expiresInS: UPLOAD_TTL_S };
}

export async function storeUpload(config: Config, userId: string, token: string | undefined, body: ArrayBuffer): Promise<UploadedObject> {
  const claims = await verifyUploadToken(token, config.JWT_SECRET);
  if (claims.sub !== userId) throw new ForbiddenError('This upload belongs to another session');
  if (body.byteLength !== claims.bytes) throw new ValidationError('File size does not match the upload request');
  const raw = new Uint8Array(body);
  if (sniffMediaType(raw) !== claims.contentType) throw new ValidationError('File contents do not match an allowed type');
  if (await config.MEDIA_BUCKET.head(claims.key)) throw new ConflictError('Already uploaded');

  const bytes = scrubMetadata(raw, claims.contentType);
  // Per-object keyed tag: bucket metadata never names a person and never links two uploads.
  await config.MEDIA_BUCKET.put(claims.key, bytes, {
    httpMetadata: { contentType: claims.contentType },
    customMetadata: {
      owner: await uploadOwnerTag(userId, claims.key, config.ESCROW_ENCRYPTION_KEY),
      phase: claims.phase,
      redacted: String(claims.redacted === true),
    },
  });
  return { storageKey: claims.key, publicUrl: await mediaUrl(config, claims.key), bytes: bytes.byteLength, mediaType: claims.contentType };
}

export type EvidenceRead =
  | { kind: 'body'; object: R2ObjectBody; range: ByteRange | null }
  | { kind: 'not-modified'; etag: string }
  | { kind: 'unsatisfiable'; size: number };

/** If-None-Match uses weak comparison (RFC 9110 13.1.2), so a `W/` added by a proxy still matches. */
const etagMatches = (header: string, etag: string) =>
  header.split(',').some((tag) => tag.trim() === '*' || tag.trim().replace(/^W\//, '') === etag);

type ReadHeaders = { range?: string; ifNoneMatch?: string };

/** Either header costs one extra HEAD, so a match or a bad range is answered without reading the body. */
export async function readEvidence(config: Config, key: string, { range: rangeHeader, ifNoneMatch }: ReadHeaders): Promise<EvidenceRead> {
  // A rejected (moderated-out) report takes its media with it, signed link or not.
  if (!STORAGE_KEY_PATTERN.test(key) || (await isTakenDown(config.DB, key))) throw new NotFoundError('Evidence not found');
  let range: ByteRange | null = null;
  if (rangeHeader || ifNoneMatch) {
    const head = await config.MEDIA_BUCKET.head(key);
    if (!head || head.customMetadata?.phase === 'AI_SCAN') throw new NotFoundError('Evidence not found');
    if (ifNoneMatch && etagMatches(ifNoneMatch, head.httpEtag)) return { kind: 'not-modified', etag: head.httpEtag };
    const parsed = rangeHeader ? parseRange(rangeHeader, head.size) : null;
    if (parsed === 'unsatisfiable') return { kind: 'unsatisfiable', size: head.size };
    range = parsed;
  }
  const object = await config.MEDIA_BUCKET.get(key, range ? { range } : undefined);
  // AI scan copies are never served, even in the moment before they are deleted.
  if (!object || object.customMetadata?.phase === 'AI_SCAN') throw new NotFoundError('Evidence not found');
  return { kind: 'body', object, range };
}
