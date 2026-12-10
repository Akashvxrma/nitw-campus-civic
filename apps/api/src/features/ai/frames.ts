// The privacy gate. Only the caller's own, redacted, small still images ever reach a model.
import { AI_FRAME_MAX_BYTES, AI_FRAME_MAX_PX, isVideoType, ValidationError } from '@nitw/shared';
import type { Frame } from '../../shared/ai/provider';
import type { Config } from '../../shared/config';
import { uploadOwnerTag } from '../../shared/escrow';
import { imageSize } from './image-size';
import * as repo from './repository';

export type CheckedFrames = { frames: Frame[]; media: { id: string; issueId: string } | null };

async function checkFrame(config: Config, userId: string, key: string) {
  const head = await config.MEDIA_BUCKET.head(key);
  const owner = await uploadOwnerTag(userId, key, config.ESCROW_ENCRYPTION_KEY);
  if (!head || head.customMetadata?.owner !== owner) throw new ValidationError('Upload not found');

  // Filed evidence is judged by its row; a draft frame by what was declared when its upload slot was minted.
  const row = await repo.findEvidenceByKey(config.DB, key);
  const temporary = head.customMetadata.phase === 'AI_SCAN';
  const redacted = row ? row.redactedClientSide : temporary && head.customMetadata.redacted === 'true';

  try {
    if (!redacted) throw new ValidationError('Only photos redacted on your device can be analysed');
    const mimeType = head.httpMetadata?.contentType ?? '';
    if (isVideoType(mimeType) || head.size > AI_FRAME_MAX_BYTES) throw new ValidationError('AI assist takes small still images only');
    const object = await config.MEDIA_BUCKET.get(key);
    if (!object) throw new ValidationError('Upload not found');
    const data = new Uint8Array(await new Response(object.body as unknown as ReadableStream).arrayBuffer());
    const size = imageSize(data, mimeType);
    if (!size || Math.max(size.width, size.height) > AI_FRAME_MAX_PX) throw new ValidationError(`Frames must be ${AI_FRAME_MAX_PX} px or smaller`);
    return { frame: { mimeType, data }, media: row ? { id: row.id, issueId: row.issueId } : null };
  } finally {
    // A scan copy has done its job once read (or refused); it is never kept.
    if (temporary && !row) await config.MEDIA_BUCKET.delete(key);
  }
}

export async function loadFrames(config: Config, userId: string, storageKeys: string[]): Promise<CheckedFrames> {
  if (new Set(storageKeys).size !== storageKeys.length) throw new ValidationError('Each frame must be a separate upload');
  const frames: Frame[] = [];
  let media: CheckedFrames['media'] = null;
  for (const key of storageKeys) {
    const checked = await checkFrame(config, userId, key);
    frames.push(checked.frame);
    media ??= checked.media;
  }
  return { frames, media };
}
