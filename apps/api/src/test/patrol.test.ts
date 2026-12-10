// FR-19 server side: staff only, outdoor only, photos only, 30 drafts per patrol.
import { campusData } from '@nitw/shared/campus';
import { contains, createPatrolFence, createSpatialResolver, describeAssets, type Geometry, type Position } from '@nitw/shared/spatial';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { seedSpatial } from '../features/spatial/seed';
import { logger } from '../shared/logger';
import { createTestDb } from './d1';
import { makeEnv, makeUser, type TestUser } from './lifecycle-helpers';
import { call, FILES, report, upload, type Env } from './report-helpers';

vi.spyOn(logger, 'info').mockImplementation(() => {});
vi.spyOn(logger, 'error').mockImplementation(() => {});

const assets = describeAssets(campusData);
const fence = createPatrolFence(campusData);
const resolver = createSpatialResolver(campusData);

function insidePoint(geometry: Geometry): Position {
  const flat = (geometry.coordinates as unknown[]).flat(Infinity) as number[];
  const xs = flat.filter((_, i) => i % 2 === 0);
  const ys = flat.filter((_, i) => i % 2 === 1);
  for (let i = 1; i < 40; i++) {
    for (let j = 1; j < 40; j++) {
      const point: Position = [Math.min(...xs) + ((Math.max(...xs) - Math.min(...xs)) * i) / 40, Math.min(...ys) + ((Math.max(...ys) - Math.min(...ys)) * j) / 40];
      if (contains(geometry, point)) return point;
    }
  }
  throw new Error('no interior point');
}

const ramaapa = assets.get('relation/3169451')!.geometry;
const nab = assets.get('way/360995818')!.geometry;
const road = campusData.roads.features
  .flatMap((f) => (f.geometry.type === 'LineString' ? f.geometry.coordinates : []))
  .find((p) => fence(p) === null && resolver.resolve(p).snap_type === 'ROAD')!;

let test: Awaited<ReturnType<typeof createTestDb>>;
let env: Env;
let resolverUser: TestUser;
beforeAll(async () => {
  test = await createTestDb();
  env = makeEnv(test.db);
  await seedSpatial(test.db, 'test');
  resolverUser = await makeUser(env, 'RESOLVER');
});
afterAll(() => test.dispose());

const validate = (user: TestUser | null, point: Position) => call(env, user?.token ?? null, 'POST', '/api/patrol/validate-point', { json: { point } });
const patrolReport = (user: TestUser, patrolId: string, overrides: Record<string, unknown> = {}) =>
  call(env, user.token, 'POST', '/api/issues', { json: report({ point: road, floorLevel: null, roomLabel: '', landmarkNote: 'beside the path', patrol: { patrolId }, ...overrides }) });

describe('role gate', () => {
  it.each(['STUDENT', 'FACULTY_STAFF'] as const)('refuses %s with 403, for the check and for tagged submissions', async (role) => {
    const user = await makeUser(env, role);
    expect((await validate(user, road)).status).toBe(403);
    expect((await patrolReport(user, crypto.randomUUID())).status).toBe(403);
  });

  it('needs sign-in and lets resolvers and moderators through', async () => {
    expect((await validate(null, road)).status).toBe(401);
    expect((await validate(await makeUser(env, 'MODERATOR_ADMIN'), road)).status).toBe(200);
    const res = await validate(resolverUser, road);
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ allowed: true, snapType: 'ROAD' });
  });
});

describe('indoor geofence', () => {
  it.each([['Ramaapa Hostel', ramaapa], ['New Academic Building', nab]] as const)('blocks a point inside %s', async (_name, geometry) => {
    const point = insidePoint(geometry);
    expect(contains(geometry, point)).toBe(true);
    expect(fence(point)).toBe('inside_building');
    const res = await validate(resolverUser, point);
    expect(res.status).toBe(422);
    expect(await res.text()).toContain('Patrol paused inside residential/academic buildings');
    expect((await patrolReport(resolverUser, crypto.randomUUID(), { point })).status).toBe(422);
  });

  it('accepts photos only', async () => {
    const video = await upload(env, resolverUser.token, 'video/mp4', FILES.mp4);
    const res = await patrolReport(resolverUser, crypto.randomUUID(), { category: 'ROAD_PATHWAY', media: [{ storageKey: video.storageKey }] });
    expect(res.status).toBe(422);
  });
});

it('files at most 30 issues per patrol, outside the citizen quota of 10 a day', async () => {
  const user = await makeUser(env, 'RESOLVER');
  const patrolId = crypto.randomUUID();
  for (let i = 0; i < 30; i++) expect((await patrolReport(user, patrolId)).status).toBe(201);
  expect((await patrolReport(user, patrolId)).status).toBe(429);
  // A second patrol still works; a third hits the daily ceiling of 60.
  const second = crypto.randomUUID();
  for (let i = 0; i < 30; i++) expect((await patrolReport(user, second)).status).toBe(201);
  expect((await patrolReport(user, crypto.randomUUID())).status).toBe(429);
}, 30_000);
