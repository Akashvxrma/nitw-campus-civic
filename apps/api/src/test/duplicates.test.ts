// FR-11: spatial (<= 25 m outdoor) and floor-aware (same anchor + floor indoor) duplicate detection.
import type { DuplicateCandidate } from '@nitw/shared';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { seedSpatial } from '../features/spatial/seed';
import { logger } from '../shared/logger';
import { createTestDb } from './d1';
import { insertIssueRow, makeEnv } from './lifecycle-helpers';
import { call, HOSTEL } from './report-helpers';

vi.spyOn(logger, 'info').mockImplementation(() => {});
vi.spyOn(logger, 'error').mockImplementation(() => {});

let test: Awaited<ReturnType<typeof createTestDb>>;
let env: ReturnType<typeof makeEnv>;
/** An ACAD road point (snaps to ROAD); 1e-5 degrees of latitude is about 1.11 m. */
const ROAD: [number, number] = [79.5321547, 17.9822566];
const north = (m: number): [number, number] => [ROAD[0], ROAD[1] + m / 111_320];
const DAY = 24 * 3600_000;
const HOSTEL_ANCHOR = 'relation/3169451';

async function dupes(query: Record<string, string | number>, e = env) {
  const qs = new URLSearchParams(Object.entries(query).map(([k, v]) => [k, String(v)]));
  const res = await call(e, null, 'GET', `/api/issues/duplicates?${qs}`);
  return { status: res.status, candidates: res.ok ? ((await res.json()) as { candidates: DuplicateCandidate[] }).candidates : [] };
}
const ids = (c: DuplicateCandidate[]) => c.map((x) => x.title);

beforeAll(async () => {
  test = await createTestDb();
  await seedSpatial(test.db, 'test');
  env = makeEnv(test.db);
  const outdoor = { zone: 'ACAD', snap: 'ROAD' };
  await insertIssueRow(test.db, { ...outdoor, category: 'ROAD_PATHWAY', point: north(10), title: 'road-10m' });
  await insertIssueRow(test.db, { ...outdoor, category: 'ROAD_PATHWAY', point: north(40), title: 'road-40m' });
  await insertIssueRow(test.db, { ...outdoor, category: 'GARBAGE_WASTE', point: north(5), title: 'garbage-5m' });
  await insertIssueRow(test.db, { ...outdoor, category: 'DRAINAGE_WATERLOGGING', point: north(12), title: 'drain-12m' });
  await insertIssueRow(test.db, { ...outdoor, category: 'ROAD_PATHWAY', point: north(15), title: 'road-resolved-10d', status: 'Resolved', resolvedAt: Date.now() - 10 * DAY });
  await insertIssueRow(test.db, { ...outdoor, category: 'ROAD_PATHWAY', point: north(16), title: 'road-resolved-40d', status: 'Resolved', resolvedAt: Date.now() - 40 * DAY });
  await insertIssueRow(test.db, { ...outdoor, category: 'ROAD_PATHWAY', point: north(8), title: 'road-archived', status: 'Archived' });
  await insertIssueRow(test.db, { zone: 'ACAD', snap: 'NEAR_BUILDING', category: 'ROAD_PATHWAY', point: north(6), floor: 2, title: 'upper-floor-6m' });
  const indoor = { zone: 'MHOST', snap: 'INSIDE_BUILDING', anchor: HOSTEL_ANCHOR, category: 'WASHROOM_SANITATION', point: HOSTEL };
  await insertIssueRow(test.db, { ...indoor, floor: 4, title: 'washroom-f4', observations: 3 });
  await insertIssueRow(test.db, { ...indoor, floor: 5, title: 'washroom-f5' });
  await insertIssueRow(test.db, { ...indoor, floor: null, title: 'washroom-nofloor' });
});
afterAll(() => test.dispose());

describe('outdoor (ROAD / AMENITY / OPEN_ZONE): metres() <= 25', () => {
  it('matches within 25 m, nearest first, and not beyond', async () => {
    const { candidates } = await dupes({ lng: ROAD[0], lat: ROAD[1], category: 'ROAD_PATHWAY' });
    expect(ids(candidates)).toEqual(['road-10m', 'road-resolved-10d']);
    expect(candidates[0]!.distanceM).toBeGreaterThanOrEqual(9);
    expect(candidates[0]!.distanceM).toBeLessThanOrEqual(11);
    expect(candidates[0]!.floorMatch).toBeNull();
  });

  it('skips other categories, archived issues, issues resolved over 30 days ago, and upper-floor reports', async () => {
    const titles = ids((await dupes({ lng: ROAD[0], lat: ROAD[1], category: 'ROAD_PATHWAY' })).candidates);
    for (const absent of ['garbage-5m', 'road-archived', 'road-resolved-40d', 'upper-floor-6m', 'road-40m']) expect(titles).not.toContain(absent);
  });

  it('treats WATER_SUPPLY and DRAINAGE_WATERLOGGING as one linked group', async () => {
    expect(ids((await dupes({ lng: ROAD[0], lat: ROAD[1], category: 'WATER_SUPPLY' })).candidates)).toEqual(['drain-12m']);
  });
});

describe('indoor (INSIDE_BUILDING / NEAR_BUILDING): same osm_anchor and floor', () => {
  const at = { lng: HOSTEL[0], lat: HOSTEL[1], category: 'WASHROOM_SANITATION' };

  it('matches the same floor first, then reports with no floor', async () => {
    const { candidates } = await dupes({ ...at, floor: 4 });
    expect(ids(candidates)).toEqual(['washroom-f4', 'washroom-nofloor']);
    expect(candidates.map((c) => c.floorMatch)).toEqual(['same_floor', 'floor_unknown']);
    expect(candidates[0]!.distanceM).toBeNull();
  });

  it('does not merge a different floor of the same building', async () => {
    expect(ids((await dupes({ ...at, floor: 7 })).candidates)).toEqual(['washroom-nofloor']);
  });

  it('matches every floor when the new report has none, capped at 3', async () => {
    expect(ids((await dupes(at)).candidates)).toHaveLength(3);
  });

  it('uses the server-resolved building, not a client osm_anchor', async () => {
    expect(ids((await dupes({ ...at, floor: 4, osm_anchor: 'way/1' })).candidates)).toContain('washroom-f4');
  });
});

describe('boundary', () => {
  it('validates the query and returns nothing off campus', async () => {
    expect((await dupes({ lng: ROAD[0], lat: ROAD[1] })).status).toBe(422);
    expect((await dupes({ lng: '', lat: ROAD[1], category: 'ROAD_PATHWAY' })).status).toBe(422);
    expect((await dupes({ lng: HOSTEL[0], lat: HOSTEL[1], category: 'WASHROOM_SANITATION', floor: 'x' })).status).toBe(422);
    expect((await dupes({ lng: 79.6, lat: 18.05, category: 'ROAD_PATHWAY' })).candidates).toEqual([]);
  });

  it('follows publicRead and leaks no reporter fields', async () => {
    expect((await dupes({ lng: ROAD[0], lat: ROAD[1], category: 'ROAD_PATHWAY' }, makeEnv(test.db, { PUBLIC_READ_ENABLED: 'false' }))).status).toBe(401);
    const text = JSON.stringify((await dupes({ lng: ROAD[0], lat: ROAD[1], category: 'ROAD_PATHWAY' })).candidates);
    expect(text).not.toMatch(/creator|reporter|hmac/i);
  });
});
