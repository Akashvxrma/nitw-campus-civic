import { describe, expect, it } from 'vitest';
import { landmarkManifestSchema } from './landmark-schemas';

const ramappa = {
  osmId: 'relation/3169451',
  name: 'Ramappa Hostel',
  modelUrl: '/models/campus/ramappa-hostel.glb',
  bearingDeg: 0,
  scale: 1,
  groundOffsetM: 0,
  levels: 10,
};

describe('landmarkManifestSchema', () => {
  it('accepts a well-formed manifest', () => {
    expect(landmarkManifestSchema.parse({ version: 1, landmarks: [ramappa] }).landmarks[0]?.levels).toBe(10);
  });

  it.each([
    ['a node id', { osmId: 'node/1' }],
    ['an off-site model', { modelUrl: 'https://cdn.example.com/x.glb' }],
    ['a path escape', { modelUrl: '/models/campus/../secret.glb' }],
    ['a zero scale', { scale: 0 }],
    ['fractional levels', { levels: 2.5 }],
    ['an unknown key', { colour: 'red' }],
  ])('rejects %s', (_label, patch) => {
    expect(landmarkManifestSchema.safeParse({ version: 1, landmarks: [{ ...ramappa, ...patch }] }).success).toBe(false);
  });

  it('rejects duplicate osmIds and unknown versions', () => {
    expect(landmarkManifestSchema.safeParse({ version: 1, landmarks: [ramappa, ramappa] }).success).toBe(false);
    expect(landmarkManifestSchema.safeParse({ version: 2, landmarks: [] }).success).toBe(false);
  });
});
