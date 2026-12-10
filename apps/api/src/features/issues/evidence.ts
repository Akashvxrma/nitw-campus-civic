// Which uploads may be attached: they must exist, be the caller's own, be BEFORE shots, and be unused.
import { isVideoType, ValidationError, type CreateIssueInput, type MediaType } from '@nitw/shared';
import type { Config } from '../../shared/config';
import { publicUrlFor } from '../uploads/service';
import { isAnyKeyAttached } from './create-repository';

export async function checkEvidence(config: Config, owner: string, media: CreateIssueInput['media']) {
  const keys = media.map((m) => m.storageKey);
  if (new Set(keys).size !== keys.length || (await isAnyKeyAttached(config.DB, keys))) {
    throw new ValidationError('Evidence is already attached to a report');
  }
  const files = await Promise.all(
    media.map(async (m) => {
      const object = await config.MEDIA_BUCKET.head(m.storageKey);
      if (!object || object.customMetadata?.owner !== owner || object.customMetadata.phase !== 'BEFORE') {
        throw new ValidationError('Evidence upload not found');
      }
      const mediaType = object.httpMetadata?.contentType as MediaType;
      return { ...m, bytes: object.size, mediaType, publicUrl: publicUrlFor(m.storageKey) };
    }),
  );
  if (files.length > 1 && files.some((f) => isVideoType(f.mediaType))) {
    throw new ValidationError('Attach up to three photos or one video');
  }
  return files;
}
