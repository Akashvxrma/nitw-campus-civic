// RFC 9110 §14 single byte-range parsing for evidence playback (iOS Safari will not play MP4 without it).
export type ByteRange = { offset: number; length: number };

/**
 * null: no usable Range (absent, multi-range or malformed), so the whole object is sent with 200.
 * 'unsatisfiable': the range starts past the end, which is a 416.
 */
export function parseRange(header: string | undefined, size: number): ByteRange | null | 'unsatisfiable' {
  const match = header && /^bytes=(\d{0,15})-(\d{0,15})$/.exec(header.trim());
  if (!match) return null;
  const [, first = '', last = ''] = match;
  if (!first && !last) return null;
  if (!first) {
    const suffix = Number(last);
    if (suffix === 0 || size === 0) return 'unsatisfiable';
    const offset = Math.max(0, size - suffix);
    return { offset, length: size - offset };
  }
  const start = Number(first);
  if (start >= size) return 'unsatisfiable';
  const end = last ? Math.min(Number(last), size - 1) : size - 1;
  if (end < start) return null;
  return { offset: start, length: end - start + 1 };
}

export const contentRange = ({ offset, length }: ByteRange, size: number) => `bytes ${offset}-${offset + length - 1}/${size}`;
