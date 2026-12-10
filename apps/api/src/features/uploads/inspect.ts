// Server-side content checks: what the bytes are, and removal of the metadata they may carry.
import type { MediaType } from '@nitw/shared';

const ascii = (b: Uint8Array, from: number, to: number) => String.fromCharCode(...b.subarray(from, to));
const starts = (b: Uint8Array, magic: number[]) => magic.every((byte, i) => b[i] === byte);
/** Excludes HEIC/AVIF and QuickTime, which share the ISO container. */
const MP4_BRANDS = /^(isom|iso[2-9]|mp4[12]|avc1|M4V |MSNV|dash|3gp[4-9])$/;

export function sniffMediaType(b: Uint8Array): MediaType | null {
  if (b.length < 16) return null;
  if (starts(b, [0xff, 0xd8, 0xff])) return 'image/jpeg';
  if (starts(b, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return 'image/png';
  if (ascii(b, 0, 4) === 'RIFF' && ascii(b, 8, 12) === 'WEBP') return 'image/webp';
  if (ascii(b, 4, 8) === 'ftyp' && MP4_BRANDS.test(ascii(b, 8, 12))) return 'video/mp4';
  if (starts(b, [0x1a, 0x45, 0xdf, 0xa3]) && ascii(b, 0, 64).includes('webm')) return 'video/webm';
  return null;
}
