import type { D1Database } from '@cloudflare/workers-types';
import { sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/d1';
import { spatialAssets, zones } from '../../shared/db/schema';

export async function upsertSpatial(
  db: D1Database,
  zoneRows: (typeof zones.$inferInsert)[],
  assetRows: (typeof spatialAssets.$inferInsert)[],
): Promise<void> {
  const orm = drizzle(db);
  // One row per statement keeps each under D1's bound-parameter limit; batch makes it atomic.
  const statements = [
    ...zoneRows.map((row) =>
      orm.insert(zones).values(row).onConflictDoUpdate({
        target: zones.zoneCode,
        set: row,
        // updated_at moves only when the zone itself changed.
        setWhere: sql`${zones.geojsonPolygon} IS NOT excluded.geojson_polygon OR ${zones.name} IS NOT excluded.name
          OR ${zones.shortLabel} IS NOT excluded.short_label OR ${zones.displayOrder} IS NOT excluded.display_order`,
      }),
    ),
    ...assetRows.map((row) =>
      orm.insert(spatialAssets).values(row).onConflictDoUpdate({ target: spatialAssets.osmAnchor, set: row }),
    ),
  ];
  const [first, ...rest] = statements;
  if (first) await orm.batch([first, ...rest]);
}
