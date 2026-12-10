// Pixel size from the file header, so the 720 px cap does not depend on the client's say-so.
export type Size = { width: number; height: number };

const ascii = (b: Uint8Array, at: number, length: number) => String.fromCharCode(...b.subarray(at, at + length));

function jpegSize(b: Uint8Array, view: DataView): Size | null {
  for (let at = 2; at + 9 < b.length; ) {
    if (b[at] !== 0xff) return null;
    const marker = b[at + 1]!;
    // SOF0..SOF15 carry the frame size; C4, C8 and CC share the range but are tables.
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
      return { height: view.getUint16(at + 5), width: view.getUint16(at + 7) };
    }
    at += 2 + view.getUint16(at + 2);
  }
  return null;
}

function webpSize(b: Uint8Array, view: DataView): Size | null {
  const chunk = ascii(b, 12, 4);
  const uint24 = (at: number) => b[at]! | (b[at + 1]! << 8) | (b[at + 2]! << 16);
  if (chunk === 'VP8X') return { width: uint24(24) + 1, height: uint24(27) + 1 };
  if (chunk === 'VP8 ') return { width: view.getUint16(26, true) & 0x3fff, height: view.getUint16(28, true) & 0x3fff };
  if (chunk !== 'VP8L') return null;
  const bits = view.getUint32(21, true);
  return { width: (bits & 0x3fff) + 1, height: ((bits >>> 14) & 0x3fff) + 1 };
}

/** null when the header cannot be read, which callers treat as a refusal. */
export function imageSize(bytes: Uint8Array, mimeType: string): Size | null {
  if (bytes.length < 30) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (mimeType === 'image/jpeg') return jpegSize(bytes, view);
  if (mimeType === 'image/webp') return webpSize(bytes, view);
  if (mimeType === 'image/png') return { width: view.getUint32(16), height: view.getUint32(20) };
  return null;
}
