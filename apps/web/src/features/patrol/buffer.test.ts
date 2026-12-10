import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { sampleTimes } from '../report/ai/video-frames';
import { framesSince, listCandidates, pushFrame, saveCandidate } from './buffer';

const data = new ArrayBuffer(4);
const point: [number, number] = [79.53, 17.98];

describe('nitw-patrol-buffer', () => {
  it('keeps a rolling 60 seconds of frames', async () => {
    for (const at of [1_000, 30_000, 62_000]) await pushFrame({ at, data, sharpness: 100, point });
    expect((await framesSince(0)).map((f) => f.at)).toEqual([30_000, 62_000]);
  });

  it('shows only the owner’s fresh drafts and deletes the rest', async () => {
    const now = Date.now();
    const draft = (id: string, ownerId: string, at: number) => saveCandidate({ id, ownerId, patrolId: 'p', at, point, data });
    await draft('mine', 'a', now);
    await draft('old', 'a', now - 49 * 3600_000);
    await draft('theirs', 'b', now);
    expect((await listCandidates('a', now)).map((c) => c.id)).toEqual(['mine']);
    expect(await listCandidates('b', now)).toEqual([]);
  });
});

it('samples a clip at no more than 1.5 fps and 6 frames', () => {
  expect(sampleTimes(15)).toHaveLength(6);
  expect(sampleTimes(2)).toHaveLength(3);
  expect(sampleTimes(0.4)).toHaveLength(1);
});
