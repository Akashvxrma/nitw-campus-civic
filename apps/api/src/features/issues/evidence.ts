// Which uploads may be attached: they must exist, be the caller's own, match the phase, and be unused.
import { isVideoType, MAX_PHOTOS, ValidationError, type MediaType } from '@nitw/shared';
import type { Config } from '../../shared/config';
import { uploadOwnerTag } from '../../shared/escrow';
import { isAnyKeyAttached } from './create-repository';

type Phase = 'BEFORE' | 'OBSERVATION' | 'AFTER';
type MediaRef = { storageKey: string; width?: number; height?: number };
export type CheckedFile = MediaRef & { bytes: number; mediaType: MediaType };

export async function checkEvidence(
  config: Config,
  userId: string,
  media: MediaRef[],
  phase: Phase,
  { max = MAX_PHOTOS, photosOnly = false } = {},
): Promise<CheckedFile[]> {
  const keys = media.map((m) => m.storageKey);
  if (keys.length > max) throw new ValidationError(`Attach at most ${max} file${max === 1 ? '' : 's'}`);
  if (new Set(keys).size !== keys.length || (await isAnyKeyAttached(config.DB, keys))) {
    throw new ValidationError('Evidence is already attached to a report');
  }
  const files = await Promise.all(
    media.map(async (m) => {
      const object = await config.MEDIA_BUCKET.head(m.storageKey);
      const owner = await uploadOwnerTag(userId, m.storageKey, config.ESCROW_ENCRYPTION_KEY);
      if (!object || object.customMetadata?.owner !== owner || object.customMetadata.phase !== phase) {
        throw new ValidationError('Evidence upload not found');
      }
      const mediaType = object.httpMetadata?.contentType as MediaType;
      if (photosOnly && isVideoType(mediaType)) throw new ValidationError('Attach a photo, not a video');
      return { ...m, bytes: object.size, mediaType };
    }),
  );
  if (files.length > 1 && files.some((f) => isVideoType(f.mediaType))) {
    throw new ValidationError('Attach up to three photos or one video');
  }
  return files;
}
