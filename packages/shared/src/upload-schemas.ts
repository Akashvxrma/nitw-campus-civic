import { z } from 'zod';

/** NFR-04: the only media types accepted, with their stored file extension. */
export const MEDIA_EXTENSIONS = {
  'image/webp': 'webp',
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'video/mp4': 'mp4',
  'video/webm': 'webm',
} as const;

export type MediaType = keyof typeof MEDIA_EXTENSIONS;
export const MEDIA_TYPES = Object.keys(MEDIA_EXTENSIONS) as [MediaType, ...MediaType[]];
export const EVIDENCE_PHASES = ['BEFORE', 'OBSERVATION', 'AFTER'] as const;

export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
export const MAX_VIDEO_BYTES = 15 * 1024 * 1024;
export const MAX_VIDEO_SECONDS = 30;
export const MAX_PHOTOS = 3;

export const isVideoType = (type: string) => type.startsWith('video/');
export const maxBytesFor = (type: string) => (isVideoType(type) ? MAX_VIDEO_BYTES : MAX_IMAGE_BYTES);

/** Server-minted names only: no slashes or dots beyond the extension, so a key can never traverse. */
export const STORAGE_KEY_PATTERN = /^[0-9a-f-]{36}\.(webp|jpg|png|mp4|webm)$/;
export const storageKeySchema = z.string().regex(STORAGE_KEY_PATTERN, 'Invalid storage key');

export const presignRequestSchema = z
  .strictObject({
    filename: z.string().min(1).max(200),
    contentType: z.enum(MEDIA_TYPES),
    bytes: z.number().int().positive(),
    phase: z.enum(EVIDENCE_PHASES),
  })
  .refine((v) => v.bytes <= maxBytesFor(v.contentType), { path: ['bytes'], message: 'File is too large' });

export type PresignRequest = z.infer<typeof presignRequestSchema>;
export type UploadedObject = { storageKey: string; publicUrl: string; bytes: number; mediaType: MediaType };
