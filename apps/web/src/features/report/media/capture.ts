// Turns a picked file into safe-to-keep evidence. The original File is never stored.
import { isVideoType, MAX_PHOTOS, MAX_VIDEO_BYTES, MAX_VIDEO_SECONDS, type MediaType } from '@nitw/shared';
import { randomId } from '../../../lib/id';
import { blurFace } from './blur';
import { findFaces } from './faces';
import { decodeToCanvas } from './sanitize';

export type Photo = { id: string; canvas: HTMLCanvasElement; takenAt: Date; faces: number; autoChecked: boolean };
export type Video = { blob: Blob; type: MediaType; url: string };
export type Media = { photos: Photo[]; video: Video | null };

export const NO_MEDIA: Media = { photos: [], video: null };

export async function toPhoto(file: Blob): Promise<Photo> {
  const canvas = await decodeToCanvas(file);
  const { boxes, complete } = await findFaces(canvas);
  boxes.forEach((box) => blurFace(canvas, box));
  return { id: randomId(), canvas, takenAt: new Date(), faces: boxes.length, autoChecked: complete };
}

const durationOf = (url: string) =>
  new Promise<number>((resolve, reject) => {
    const video = document.createElement('video');
    video.preload = 'metadata';
    video.onloadedmetadata = () => resolve(video.duration);
    video.onerror = () => reject(new Error('That video could not be read'));
    video.src = url;
  });

async function toVideo(file: File): Promise<Video> {
  if (file.type !== 'video/mp4' && file.type !== 'video/webm') throw new Error('Videos must be MP4 or WebM. Add photos instead.');
  if (file.size > MAX_VIDEO_BYTES) throw new Error('That video is over 15 MB. Record a shorter one.');
  const url = URL.createObjectURL(file);
  const seconds = await durationOf(url);
  if (!(seconds <= MAX_VIDEO_SECONDS + 0.5)) {
    URL.revokeObjectURL(url);
    throw new Error(`Videos must be ${MAX_VIDEO_SECONDS} seconds or shorter.`);
  }
  return { blob: file, type: file.type, url };
}

/** Adds picked files to the current media: up to three photos, or one video on its own. */
export async function addFiles(current: Media, files: File[]): Promise<Media> {
  const video = files.find((f) => isVideoType(f.type));
  if (video) {
    if (current.photos.length || files.length > 1) throw new Error('Attach either photos or one video, not both.');
    if (current.video) URL.revokeObjectURL(current.video.url);
    return { photos: [], video: await toVideo(video) };
  }
  if (current.video) throw new Error('Remove the video before adding photos.');
  if (current.photos.length + files.length > MAX_PHOTOS) throw new Error(`Attach up to ${MAX_PHOTOS} photos.`);
  const photos = [...current.photos];
  for (const file of files) photos.push(await toPhoto(file)); // one at a time: phones are short on memory
  return { photos, video: null };
}
