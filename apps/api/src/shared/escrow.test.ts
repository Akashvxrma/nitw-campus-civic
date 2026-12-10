import { ANONYMOUS_AUTHOR } from '@nitw/shared';
import { describe, expect, it } from 'vitest';
import { testSecrets } from '../test/env';
import { decryptIdentity, encryptIdentity, reporterHmac, toPublicIssue } from './escrow';

const key = testSecrets.ESCROW_ENCRYPTION_KEY;
const otherKey = btoa('fedcba9876543210fedcba9876543210');

describe('reporter_hmac', () => {
  it('is stable per user, distinct across users and keys', async () => {
    const a = await reporterHmac('user-a', key);
    expect(a).toMatch(/^[0-9a-f]{64}$/);
    expect(await reporterHmac('user-a', key)).toBe(a);
    expect(await reporterHmac('user-b', key)).not.toBe(a);
    expect(await reporterHmac('user-a', otherKey)).not.toBe(a);
  });
});

describe('reporter_identity_escrow (AES-GCM)', () => {
  it('round-trips and never stores the plaintext', async () => {
    const hmac = await reporterHmac('user-a', key);
    const blob = await encryptIdentity('user-a', hmac, key);
    expect(blob).not.toContain('user-a');
    expect(await encryptIdentity('user-a', hmac, key)).not.toBe(blob); // fresh IV each time
    expect(await decryptIdentity(blob, hmac, key)).toBe('user-a');
  });

  it('fails on a wrong key, a swapped row, or tampering', async () => {
    const hmac = await reporterHmac('user-a', key);
    const blob = await encryptIdentity('user-a', hmac, key);
    const [v, iv, ct = ''] = blob.split('.');
    const flipped = `${v}.${iv}.${(ct[0] === 'A' ? 'B' : 'A') + ct.slice(1)}`;
    await expect(decryptIdentity(blob, hmac, otherKey)).rejects.toThrow();
    await expect(decryptIdentity(blob, await reporterHmac('user-b', key), key)).rejects.toThrow();
    await expect(decryptIdentity(flipped, hmac, key)).rejects.toThrow();
  });
});

describe('toPublicIssue', () => {
  const issue = { publicId: 'NITW-INFRA-MHOST-000001', creatorUserId: 'user-a', reporterHmac: 'h', isPseudonymous: true };

  it('omits creatorUserId and shows the anonymous label', () => {
    const out = toPublicIssue(issue, 'Real Name');
    expect(out).not.toHaveProperty('creatorUserId');
    expect(out).not.toHaveProperty('reporterHmac');
    expect(out.authorDisplay).toBe(ANONYMOUS_AUTHOR);
    expect(JSON.stringify(out)).not.toMatch(/user-a|Real Name/);
  });

  it('shows the name for named reports, still without ids', () => {
    const out = toPublicIssue({ ...issue, isPseudonymous: false }, 'Real Name');
    expect(out.authorDisplay).toBe('Real Name');
    expect(out).not.toHaveProperty('creatorUserId');
  });
});
