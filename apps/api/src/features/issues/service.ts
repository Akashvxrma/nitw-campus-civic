import type { D1Database } from '@cloudflare/workers-types';
import type { MapIssues, MapQuery, PublicIdZoneCode } from '@nitw/shared';
import { unnamedLabel } from '@nitw/shared/spatial';
import { countByZoneAndStatus, findForMap } from './repository';

type AssetName = { osmAnchor: string; assetType: 'BUILDING' | 'ROAD' | 'AMENITY'; zoneCode: string; osmName: string | null; overrideName: string | null };

/** Display name of a joined spatial asset: override, OSM name, then the zone-scoped unnamed label. */
export const locationNameOf = (asset: AssetName | null) =>
  asset ? (asset.overrideName ?? asset.osmName ?? unnamedLabel(asset.assetType, asset.zoneCode as PublicIdZoneCode, asset.osmAnchor)) : null;

export async function getMapIssues(db: D1Database, query: MapQuery): Promise<MapIssues> {
  const [rows, tallies] = await Promise.all([findForMap(db, query), countByZoneAndStatus(db)]);

  const counts: MapIssues['counts'] = { total: 0, active: 0, active_by_zone: {} };
  for (const { zone, status, count } of tallies) {
    const code = zone as PublicIdZoneCode;
    if (status === 'Archived') continue;
    counts.total += count;
    if (status === 'Resolved') continue;
    counts.active += count;
    counts.active_by_zone[code] = (counts.active_by_zone[code] ?? 0) + count;
  }

  return {
    type: 'FeatureCollection',
    counts,
    features: rows.map(({ issue, asset }) => ({
      type: 'Feature',
      geometry: { type: 'Point', coordinates: [issue.longitude, issue.latitude] },
      properties: {
        public_id: issue.publicId,
        title: issue.title,
        category: issue.category,
        status: issue.status,
        severity: issue.severity,
        zone_code: issue.zoneCode as PublicIdZoneCode,
        osm_anchor: issue.osmAnchor,
        location_name: locationNameOf(asset),
        floor_level: issue.floorLevel,
        room_label: issue.roomLabel,
        observation_count: issue.observationCount,
        updated_at: issue.updatedAt.getTime(),
      },
    })),
  };
}
