import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../../lib/errors';
import { listDrafts, MAX_DRAFTS, saveDraft, type Draft } from './outbox/db';
import { createOutbox } from './outbox/outbox';

// The default sender talks to the API; every test injects its own.
vi.mock('../../lib/api-client', () => ({}));

const draft = (patch: Partial<Draft> = {}): Draft => ({
  draftId: crypto.randomUUID(),
  userId: 'u1',
  createdAt: Date.now(),
  fields: {
    point: [79.53, 17.983], category: 'WIFI_NETWORK', title: 'No signal', description: '', severity: 'low',
    isPseudonymous: false, floorLevel: null, roomLabel: '', landmarkNote: '',
  },
  files: [{ data: new Uint8Array([1, 2, 3]).buffer, type: 'image/webp' }],
  ...patch,
});
const sent = { publicId: 'NITW-INFRA-MHOST-ABC123', evidence: [] };

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory();
});

describe('offline outbox', () => {
  it('queues while offline and flushes on reconnect, keeping the media bytes', async () => {
    let online = false;
    const send = vi.fn<(d: Draft) => Promise<typeof sent>>(async () => sent);
    const box = createOutbox({ send, online: () => online });
    await expect(box.submit(draft())).resolves.toEqual({ status: 'queued' });
    expect(box.snapshot()).toHaveLength(1);
    expect(send).not.toHaveBeenCalled();

    online = true;
    await Promise.all([box.flush('u1'), box.flush('u1')]);
    expect(send).toHaveBeenCalledTimes(1);
    expect([...new Uint8Array(send.mock.calls[0]![0].files[0]!.data)]).toEqual([1, 2, 3]);
    expect(await listDrafts()).toEqual([]);
  });

  it('queues on a timeout but hands a refusal back to the form', async () => {
    const timeout = createOutbox({ online: () => true, send: () => Promise.reject(new DOMException('slow', 'TimeoutError')) });
    await expect(timeout.submit(draft())).resolves.toEqual({ status: 'queued' });
    const refused = createOutbox({ online: () => true, send: () => Promise.reject(new ApiError(422)) });
    await expect(refused.submit(draft())).rejects.toThrow(ApiError);
    expect(await listDrafts()).toHaveLength(1);
  });

  it('never sends another account’s draft, and parks a rejected one', async () => {
    await saveDraft(draft({ userId: 'someone-else' }));
    await saveDraft(draft());
    const send = vi.fn(() => Promise.reject(new ApiError(422)));
    const box = createOutbox({ send, online: () => true });
    await box.flush('u1');
    await box.flush('u1');
    expect(send).toHaveBeenCalledTimes(1);
    expect((await listDrafts()).filter((d) => d.error)).toHaveLength(1);
  });

  it('keeps drafts when rate limited', async () => {
    await saveDraft(draft());
    await createOutbox({ send: () => Promise.reject(new ApiError(429)), online: () => true }).flush('u1');
    expect((await listDrafts())[0]?.error).toBeUndefined();
  });

  it(`holds at most ${MAX_DRAFTS} drafts`, async () => {
    for (let i = 0; i < MAX_DRAFTS; i++) await saveDraft(draft());
    await expect(saveDraft(draft())).rejects.toThrow(/full/);
  });
});
