import type { MediaType } from '@nitw/shared';
import { decodeToCanvas, encodeImage } from '../report/media/sanitize';
import { uploadFile } from '../report/outbox/send';

/** AFTER photos go through the same canvas re-encode as reports: EXIF and GPS never leave the device. */
export async function uploadAfter(files: File[]) {
  const keys = [];
  for (const [i, file] of files.entries()) {
    const canvas = await decodeToCanvas(file);
    const blob = await encodeImage(canvas);
    const data = { data: await blob.arrayBuffer(), type: blob.type as MediaType, width: canvas.width, height: canvas.height };
    keys.push({ storageKey: await uploadFile(data, i, 'AFTER'), width: canvas.width, height: canvas.height });
  }
  return keys;
}
