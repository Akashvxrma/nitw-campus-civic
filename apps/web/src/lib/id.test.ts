import { afterEach, describe, expect, it, vi } from 'vitest';
import { randomId } from './id';

const V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const real = globalThis.crypto;
/** A plain-HTTP LAN origin: `crypto` exists, `randomUUID` does not. */
const insecure = (fill: (bytes: Uint8Array) => Uint8Array) => vi.stubGlobal('crypto', { getRandomValues: fill });

afterEach(() => vi.unstubAllGlobals());

describe('randomId', () => {
  it('uses crypto.randomUUID where the browser has it', () => {
    vi.stubGlobal('crypto', { randomUUID: () => 'native' });
    expect(randomId()).toBe('native');
  });

  it('builds distinct v4 UUIDs on a non-secure origin', () => {
    insecure((bytes) => real.getRandomValues(bytes as Uint8Array<ArrayBuffer>));
    const ids = Array.from({ length: 200 }, randomId);
    ids.forEach((id) => expect(id).toMatch(V4));
    expect(new Set(ids).size).toBe(200);
  });

  it('sets the version and variant bits whatever the random bytes are', () => {
    insecure((bytes) => bytes.fill(0));
    expect(randomId()).toBe('00000000-0000-4000-8000-000000000000');
    insecure((bytes) => bytes.fill(0xff));
    expect(randomId()).toBe('ffffffff-ffff-4fff-bfff-ffffffffffff');
  });
});
