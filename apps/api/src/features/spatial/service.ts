import type { D1Database } from '@cloudflare/workers-types';
import { campusData } from '@nitw/shared/campus';
import { createSpatialResolver, type Position, type ResolveResult } from '@nitw/shared/spatial';
import { countAssets, listZones } from './repository';

// Built once per isolate, on first use.
let resolver: ReturnType<typeof createSpatialResolver> | undefined;

export function resolvePoint(point: Position): ResolveResult {
  resolver ??= createSpatialResolver(campusData);
  return resolver.resolve(point);
}

export async function getCatalog(db: D1Database) {
  const [zones, counts] = await Promise.all([listZones(db), countAssets(db)]);
  const total = (rows: typeof counts) => rows.reduce((sum, r) => sum + r.count, 0);
  const grouped = (key: 'assetType' | 'zoneCode') =>
    Object.fromEntries([...new Set(counts.map((r) => r[key]))].map((v) => [v, total(counts.filter((r) => r[key] === v))]));
  const buildings = counts.filter((r) => r.assetType === 'BUILDING');
  return {
    zones,
    overrides: campusData.overrides,
    assets: {
      total: total(counts),
      by_type: grouped('assetType'),
      by_zone: grouped('zoneCode'),
      unnamed_buildings: buildings.reduce((sum, r) => sum + r.unnamed, 0),
      abandoned: counts.reduce((sum, r) => sum + r.abandoned, 0),
    },
  };
}
