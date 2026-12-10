import type { D1Database } from '@cloudflare/workers-types';
import { and, eq } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/d1';
import { spatialAssets, zones } from '../../shared/db/schema';

export async function findZone(db: D1Database, zoneCode: string) {
  const [row] = await drizzle(db).select({ code: zones.zoneCode, name: zones.name }).from(zones).where(eq(zones.zoneCode, zoneCode));
  return row;
}

export function findBuildings(db: D1Database, zoneCode: string) {
  return drizzle(db)
    .select({ osmAnchor: spatialAssets.osmAnchor, osmName: spatialAssets.osmName, overrideName: spatialAssets.overrideName, isAbandoned: spatialAssets.isAbandoned })
    .from(spatialAssets)
    .where(and(eq(spatialAssets.zoneCode, zoneCode), eq(spatialAssets.assetType, 'BUILDING')));
}

export async function findAsset(db: D1Database, osmAnchor: string) {
  const [row] = await drizzle(db).select().from(spatialAssets).where(eq(spatialAssets.osmAnchor, osmAnchor));
  return row;
}
