// In-memory stand-in for the R2 calls the API makes: put, head, get (with an { offset, length } range), delete.
import type { R2Bucket } from '@cloudflare/workers-types';

type Stored = { bytes: Uint8Array; httpMetadata?: { contentType?: string }; customMetadata?: Record<string, string> };

export function memoryBucket() {
  const objects = new Map<string, Stored>();
  const describe = (key: string) => {
    const o = objects.get(key);
    return o && { key, size: o.bytes.length, httpEtag: `"${key}"`, httpMetadata: o.httpMetadata, customMetadata: o.customMetadata };
  };
  const bucket = {
    objects,
    async put(key: string, value: ArrayBuffer | Uint8Array, options: Omit<Stored, 'bytes'> = {}) {
      objects.set(key, { bytes: new Uint8Array(value as ArrayBuffer).slice(), ...options });
      return describe(key);
    },
    async head(key: string) {
      return describe(key) ?? null;
    },
    async get(key: string, options?: { range?: { offset: number; length: number } }) {
      const meta = describe(key);
      if (!meta) return null;
      const all = objects.get(key)!.bytes;
      const { offset = 0, length = all.length } = options?.range ?? {};
      return { ...meta, range: options?.range, body: new Blob([all.slice(offset, offset + length) as BlobPart]).stream() };
    },
    async delete(key: string) {
      objects.delete(key);
    },
  };
  return bucket as typeof bucket & R2Bucket;
}
