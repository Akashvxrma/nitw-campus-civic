import { MEDIA_EXTENSIONS, NotFoundError, STORAGE_KEY_PATTERN, ValidationError, ForbiddenError, ConflictError, type PresignRequest, type UploadedObject } from '@nitw/shared';
import type { Config } from '../../shared/config';
import { scopedPseudonym } from '../../shared/escrow';
import { sniffMediaType } from './inspect';
import { scrubMetadata } from './scrub';
import { signUploadToken, UPLOAD_TTL_S, verifyUploadToken } from './token';

export const publicUrlFor = (key: string) => `/api/public/evidence/${key}`;

export async function presignUpload(config: Config, userId: string, input: PresignRequest) {
  const storageKey = `${crypto.randomUUID()}.${MEDIA_EXTENSIONS[input.contentType]}`;
  const { contentType, bytes, phase } = input;
  const token = await signUploadToken({ sub: userId, key: storageKey, contentType, bytes, phase }, config.JWT_SECRET);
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
  // The owner is a keyed pseudonym: bucket metadata never names a person.
  await config.MEDIA_BUCKET.put(claims.key, bytes, {
    httpMetadata: { contentType: claims.contentType },
    customMetadata: { owner: await scopedPseudonym('upload', userId, config.ESCROW_ENCRYPTION_KEY), phase: claims.phase },
  });
  return { storageKey: claims.key, publicUrl: publicUrlFor(claims.key), bytes: bytes.byteLength, mediaType: claims.contentType };
}

export async function readEvidence(config: Config, key: string) {
  const object = STORAGE_KEY_PATTERN.test(key) ? await config.MEDIA_BUCKET.get(key) : null;
  if (!object) throw new NotFoundError('Evidence not found');
  return object;
}
