import type { D1Database } from '@cloudflare/workers-types';
import { asc, count, sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/d1';
import { spatialAssets, zones } from '../../shared/db/schema';

export function listZones(db: D1Database) {
  return drizzle(db)
    .select({
      code: zones.zoneCode,
      name: zones.name,
      short_label: zones.shortLabel,
      display_order: zones.displayOrder,
      bbox: zones.bbox,
    })
    .from(zones)
    .orderBy(asc(zones.displayOrder));
}

export function countAssets(db: D1Database) {
  return drizzle(db)
    .select({
      assetType: spatialAssets.assetType,
      zoneCode: spatialAssets.zoneCode,
      count: count(),
      unnamed: sql<number>`sum(${spatialAssets.osmName} IS NULL AND ${spatialAssets.overrideName} IS NULL)`,
      abandoned: sql<number>`sum(${spatialAssets.isAbandoned})`,
    })
    .from(spatialAssets)
    .groupBy(spatialAssets.assetType, spatialAssets.zoneCode);
}
