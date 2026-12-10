import { describe, expect, it } from 'vitest';
import { frameProblem, frameStats, tooDarkForAi } from '../frames';
import { campusData } from './campus';
import { contains } from './nitw-geo.js';
import { candidateBlock, createPatrolFence, dueForSample, PATROL, speedKmh } from './patrol';
import type { Geometry, Position } from './types';

const SIZE = 32;
/** A grey image from a per-pixel level. */
const image = (level: (x: number, y: number) => number) => {
  const rgba = new Uint8ClampedArray(SIZE * SIZE * 4);
  for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) rgba.fill(level(x, y), (y * SIZE + x) * 4, (y * SIZE + x) * 4 + 3);
  return frameStats(rgba, SIZE, SIZE);
};
const checker = (low: number, high: number) => image((x, y) => ((x + y) % 2 ? high : low));

describe('frame quality gate (sharpness >= 90, brightness 35-230)', () => {
  it('rejects dark, blown-out and blurry frames, and keeps a sharp one', () => {
    expect(frameProblem(checker(0, 40))).toBe('dark');
    expect(frameProblem(checker(225, 255))).toBe('bright');
    expect(frameProblem(image(() => 128))).toBe('blurry');
    expect(frameProblem(image((x) => x * 7))).toBe('blurry'); // a smooth ramp has no edges
    expect(frameProblem(checker(80, 180))).toBeNull();
  });

  it('warns the AI assist off dark or flat photos', () => {
    expect(tooDarkForAi(checker(0, 40))).toBe(true);
    expect(tooDarkForAi(image(() => 120))).toBe(true);
    expect(tooDarkForAi(checker(80, 180))).toBe(false);
  });
});

const fence = createPatrolFence(campusData);

describe('geofence', () => {
  it('counts courtyards as indoors', () => {
    const holes = campusData.buildings.features.flatMap((f) => (f.geometry.type === 'Polygon' ? f.geometry.coordinates.slice(1) : f.geometry.type === 'MultiPolygon' ? f.geometry.coordinates.flatMap((p) => p.slice(1)) : []));
    for (const ring of holes) {
      const mean = ring.slice(0, -1).reduce<Position>((m, [x, y]) => [m[0] + x / (ring.length - 1), m[1] + y / (ring.length - 1)], [0, 0]);
      const courtyard: Geometry = { type: 'Polygon', coordinates: [ring] };
      if (contains(courtyard, mean)) expect(fence(mean)).toBe('inside_building');
    }
    expect(holes.length).toBeGreaterThan(0);
  });

  it('fails closed on a vague fix and outside campus', () => {
    const road = campusData.roads.features.flatMap((f) => (f.geometry.type === 'LineString' ? f.geometry.coordinates : [])).find((p) => fence(p) === null)!;
    expect(fence(road, PATROL.maxAccuracyM + 1)).toBe('weak_gps');
    expect(fence([79.6, 18.05])).toBe('outside_campus');
  });
});

describe('walk and cycle cadence', () => {
  const at: Position = [79.53, 17.983];
  const north = (m: number): Position => [at[0], at[1] + m / 111_320];
  const fix = (point: Position, ms: number) => ({ point, at: ms, accuracyM: 5 });

  it('samples only above 1.5 km/h and 15 m apart', () => {
    expect(speedKmh(fix(at, 0), fix(north(10), 10_000))).toBeCloseTo(3.6, 0);
    expect(dueForSample(null, fix(at, 0), 1)).toBe(false);
    expect(dueForSample(at, fix(north(10), 1), 5)).toBe(false);
    expect(dueForSample(at, fix(north(16), 1), 5)).toBe(true);
  });

  it('drops candidates within 20 m and stops at 30', () => {
    expect(candidateBlock([at], north(19))).toBe('duplicate');
    expect(candidateBlock([at], north(25))).toBeNull();
    const thirty = Array.from({ length: 30 }, (_, i) => north(i * 30));
    expect(candidateBlock(thirty.slice(1), north(5000))).toBeNull();
    expect(candidateBlock(thirty, north(5000))).toBe('full');
  });
});
