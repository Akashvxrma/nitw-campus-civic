import { drizzle } from 'drizzle-orm/d1';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { app } from '../app';
import { seedSpatial } from '../features/spatial/seed';
import { issues } from '../shared/db/schema';
import { logger } from '../shared/logger';
import { createTestDb } from './d1';
import { testSecrets } from './env';

vi.spyOn(logger, 'info').mockImplementation(() => {});
vi.spyOn(logger, 'error').mockImplementation(() => {});

let test: Awaited<ReturnType<typeof createTestDb>>;
const env = (publicRead: 'true' | 'false' = 'true') => ({
  DB: test.db,
  ENVIRONMENT: 'development',
  ALLOWED_ORIGINS: 'http://localhost:5173',
  PUBLIC_READ_ENABLED: publicRead,
  ...testSecrets,
});
const get = async (path: string) => {
  const res = await app.request(path, {}, env());
  return { status: res.status, body: (await res.json()) as Record<string, any> }; // eslint-disable-line @typescript-eslint/no-explicit-any
};
const resolve = (body: string) =>
  app.request('/api/spatial/resolve', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body }, env());
const ids = async (query: string) =>
  (await get(`/api/issues/map${query}`)).body.features.map((f: { properties: { public_id: string } }) => f.properties.public_id.slice(-1)).sort();

const issue = (n: number, extra: Partial<typeof issues.$inferInsert>): typeof issues.$inferInsert => ({
  publicId: `NITW-INFRA-MHOST-00000${n}`, category: 'WATER_SUPPLY', title: `Issue ${n}`, description: 'private text',
  severity: 'low', zoneCode: 'MHOST', snapType: 'INSIDE_BUILDING', latitude: 17.9835, longitude: 79.5358,
  reporterHmac: 'secret-hmac', ...extra,
});

beforeAll(async () => {
  test = await createTestDb();
  await seedSpatial(test.db, 'test');
  const orm = drizzle(test.db);
  await orm.insert(issues).values(issue(1, { osmAnchor: 'relation/3169451', floorLevel: 4, title: 'No water on 4th floor' }));
  await orm.insert(issues).values(issue(2, { category: 'ROAD_PATHWAY', severity: 'high', zoneCode: 'UTIL', status: 'In progress' }));
  await orm.insert(issues).values(issue(3, { status: 'Resolved' }));
  await orm.insert(issues).values(issue(4, { status: 'Archived' }));
  await orm.insert(issues).values(issue(5, { moderationState: 'flagged' }));
  await orm.insert(issues).values(issue(6, { moderationState: 'rejected' }));
});
afterAll(() => test.dispose());

describe('seed', () => {
  it('is idempotent and includes CAMP', async () => {
    const snapshot = async () => ({
      zones: (await test.db.prepare('SELECT * FROM zones ORDER BY zone_code').all()).results,
      assets: (await test.db.prepare('SELECT count(*) AS n FROM spatial_assets').first())?.n,
    });
    const before = await snapshot();
    await seedSpatial(test.db, 'test');
    expect(await snapshot()).toEqual(before);
    expect(before.zones).toHaveLength(8);
    expect(before.zones.find((z) => z.zone_code === 'CAMP')).toMatchObject({ name: 'Campus General / Border Sliver', display_order: 8 });
  });
});

describe('GET /api/spatial/catalog', () => {
  it('lists zones in order with overrides and asset counts', async () => {
    const { status, body } = await get('/api/spatial/catalog');
    expect(status).toBe(200);
    expect(body.zones.map((z: { code: string }) => z.code)).toEqual(['ACAD', 'CENT', 'MHOST', 'OHOSP', 'LHOST', 'SPRT', 'UTIL', 'CAMP']);
    expect(body.overrides.length).toBeGreaterThan(0);
    expect(body.assets.by_type.BUILDING).toBe(126);
    expect(body.assets.total).toBe(Object.values<number>(body.assets.by_zone).reduce((a, b) => a + b, 0));
    expect(body.assets.unnamed_buildings).toBeGreaterThan(0);
  });
});

describe('POST /api/spatial/resolve', () => {
  it('resolves a point inside Ramaapa', async () => {
    const res = await resolve(JSON.stringify({ point: [79.535857, 17.983509] }));
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({
      inside_campus: true, zone_code: 'MHOST', osm_anchor: 'relation/3169451',
      snap_type: 'INSIDE_BUILDING', building_levels: 10, is_abandoned: false,
    });
  });

  it('reports a point outside campus without snapping it', async () => {
    const res = await resolve(JSON.stringify({ point: [78.4867, 17.385] }));
    expect(await res.json()).toMatchObject({ inside_campus: false, zone_code: null, osm_anchor: null });
  });

  it.each([
    ['out-of-range latitude', JSON.stringify({ point: [79.5, 999] }), 422],
    ['string coordinates', JSON.stringify({ point: ['79.5', '17.9'] }), 422],
    ['unknown field', JSON.stringify({ point: [79.5, 17.9], zone: 'ACAD' }), 422],
    ['malformed JSON', '{', 400],
  ])('rejects %s', async (_name, body, status) => {
    expect((await resolve(body)).status).toBe(status);
  });
});

describe('GET /api/issues/map', () => {
  it('returns unarchived, unrejected issues (flagged ones stay listed) as GeoJSON without private columns', async () => {
    const { status, body } = await get('/api/issues/map');
    expect(status).toBe(200);
    expect(body.type).toBe('FeatureCollection');
    expect(await ids('')).toEqual(['1', '2', '3', '5']);
    expect(body.counts).toEqual({ total: 4, active: 3, active_by_zone: { MHOST: 2, UTIL: 1 } });
    expect(JSON.stringify(body)).not.toMatch(/secret-hmac|private text|reporter|creator/);
  });

  it.each([
    ['?zone=UTIL', ['2']],
    ['?category=WATER_SUPPLY', ['1', '3', '5']],
    ['?status=In%20progress', ['2']],
    ['?status=Archived', ['4']],
    ['?severity=high', ['2']],
    ['?q=ramaapa', ['1']],
    ['?q=000002', ['2']],
    ['?q=%25', []],
    ['?zone=UTIL&severity=low', []],
  ])('filters %s', async (query, expected) => {
    expect(await ids(query)).toEqual(expected);
  });

  it.each(['?zone=NOPE', '?severity=urgent', `?q=${'x'.repeat(81)}`, '?zone=ACAD&zone=UTIL'])('rejects %s', async (query) => {
    const { status, body } = await get(`/api/issues/map${query}`);
    expect(status).toBe(422);
    expect(body.error.code).toBe('VALIDATION_ERROR');
  });
});

describe('PUBLIC_READ_ENABLED=false', () => {
  it.each(['/api/spatial/catalog', '/api/issues/map'])('requires sign-in for %s', async (path) => {
    expect((await app.request(path, {}, env('false'))).status).toBe(401);
  });

  it('leaves health checks open', async () => {
    expect((await app.request('/health', {}, env('false'))).status).toBe(200);
  });
});
