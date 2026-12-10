// Still frames from a local clip. The video itself is never sent for analysis.
import { AI_CLIP_FPS, AI_MAX_FRAMES } from '@nitw/shared';
import { context2d, createCanvas, fitWithin } from '../media/sanitize';

/** Evenly spaced, at most 1.5 per second and 6 in all. */
export function sampleTimes(seconds: number): number[] {
  const count = Math.max(1, Math.min(AI_MAX_FRAMES, Math.floor(seconds * AI_CLIP_FPS)));
  return Array.from({ length: count }, (_, i) => ((i + 0.5) * seconds) / count);
}

const once = (video: HTMLVideoElement, event: string) =>
  new Promise<void>((resolve, reject) => {
    video.addEventListener(event, () => resolve(), { once: true });
    video.addEventListener('error', () => reject(new Error('That video could not be read')), { once: true });
  });

export async function videoFrames(url: string, pick: (seconds: number) => number[], max: number): Promise<HTMLCanvasElement[]> {
  const video = Object.assign(document.createElement('video'), { muted: true, preload: 'auto' });
  const loaded = once(video, 'loadeddata');
  video.src = url;
  await loaded;
  const frames: HTMLCanvasElement[] = [];
  for (const time of pick(video.duration)) {
    const seeked = once(video, 'seeked');
    video.currentTime = time;
    await seeked;
    const { width, height } = fitWithin(video.videoWidth, video.videoHeight, max);
    const canvas = createCanvas(width, height);
    context2d(canvas).drawImage(video, 0, 0, width, height);
    frames.push(canvas);
  }
  return frames;
}
