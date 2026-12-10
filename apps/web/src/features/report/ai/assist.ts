// FR-17 in the browser: small redacted frames, a light check, one request. Any trouble means "choose by hand".
import { AI_CLIP_MAX_SECONDS, AI_FRAME_MAX_PX, tooDarkForAi, TOO_DARK_MESSAGE, type AnalyzeResult } from '@nitw/shared';
import { api } from '../../../lib/api-client';
import { toApiError, unwrap, userMessage } from '../../../lib/errors';
import { blurFace } from '../media/blur';
import type { Media } from '../media/capture';
import { findFaces } from '../media/faces';
import { scaled, statsOf } from '../media/gate';
import { encodeImage } from '../media/sanitize';
import { uploadFile } from '../outbox/send';
import { sampleTimes, videoFrames } from './video-frames';

export type Suggested = Extract<AnalyzeResult, { status: 'suggestion' }> & { previews: string[] };
export type Outcome = { kind: 'suggestion'; result: Suggested } | { kind: 'note'; text: string } | { kind: 'silent' };

const ANALYZE_TIMEOUT_MS = 8000; // the server gives the model 6 s
const OVERALL_TIMEOUT_MS = 20_000;

/** Photos were blurred and checked on the media step; clip frames have not been, so they are blurred here. */
async function framesOf(media: Media): Promise<HTMLCanvasElement[] | string> {
  if (!media.video) return media.photos.map((p) => scaled(p.canvas, AI_FRAME_MAX_PX));
  const frames = await videoFrames(media.video.url, (seconds) => (seconds <= AI_CLIP_MAX_SECONDS + 0.5 ? sampleTimes(seconds) : []), AI_FRAME_MAX_PX);
  if (!frames.length) return `AI assist works with clips up to ${AI_CLIP_MAX_SECONDS} seconds.`;
  for (const frame of frames) {
    const { boxes, complete } = await findFaces(frame);
    if (!complete) return 'Face blur is unavailable on this device, so AI assist is off for videos.';
    boxes.forEach((box) => blurFace(frame, box));
  }
  return frames;
}

async function run(media: Media): Promise<Outcome> {
  const frames = await framesOf(media);
  if (typeof frames === 'string') return { kind: 'note', text: frames };
  const usable = frames.filter((frame) => !tooDarkForAi(statsOf(frame)));
  if (!usable.length) return { kind: 'note', text: TOO_DARK_MESSAGE };

  const storageKeys: string[] = [];
  for (const [index, canvas] of usable.entries()) {
    const blob = await encodeImage(canvas);
    storageKeys.push(await uploadFile({ data: await blob.arrayBuffer(), type: blob.type as 'image/webp' | 'image/jpeg' }, index, 'AI_SCAN'));
  }
  const res = await api.api.ai['analyze-media'].$post({ json: { storageKeys } }, { init: { signal: AbortSignal.timeout(ANALYZE_TIMEOUT_MS) } });
  // The daily limit is worth saying; every other refusal just leaves the manual pickers.
  if ((res.status as number) === 429) return { kind: 'note', text: userMessage(await toApiError(res)) };
  const result = await unwrap<AnalyzeResult>(Promise.resolve(res));
  if (result.status === 'manual') {
    return result.reason === 'low_confidence' ? { kind: 'note', text: 'AI was not sure about this one. Choose the category yourself.' } : { kind: 'silent' };
  }
  return { kind: 'suggestion', result: { ...result, previews: usable.map((c) => c.toDataURL('image/jpeg', 0.7)) } };
}

/** Never rejects: a slow or broken assistant must not get in the way of reporting. */
export async function suggestFor(media: Media): Promise<Outcome> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<Outcome>((resolve) => (timer = setTimeout(() => resolve({ kind: 'silent' }), OVERALL_TIMEOUT_MS)));
  try {
    return await Promise.race([run(media), deadline]);
  } catch {
    // Deliberately quiet (FR-17): the manual pickers below are already the fallback.
    return { kind: 'silent' };
  } finally {
    clearTimeout(timer);
  }
}
