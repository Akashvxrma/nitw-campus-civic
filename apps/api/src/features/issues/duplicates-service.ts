// FR-11: spatial and floor-aware duplicate check before a report is filed.
import { DEDUPE, isIndoor, relatedCategories, type DuplicateCandidate, type DuplicatesQuery } from '@nitw/shared';
import { metres, type Position } from '@nitw/shared/spatial';
import type { Config } from '../../shared/config';
import { mediaUrl } from '../../shared/media-url';
import { resolvePoint } from '../spatial/service';
import { findDuplicateCandidates } from './repository';
import { locationNameOf } from './service';

const M_PER_DEG_LAT = 111_320;
const DAY_MS = 24 * 3600 * 1000;

/** A box a little larger than the radius; metres() (nitw.map geo.js) makes the exact cut. */
function boxAround([lng, lat]: Position, radiusM: number): [number, number, number, number] {
  const dLat = (radiusM * 1.1) / M_PER_DEG_LAT;
  const dLng = dLat / Math.cos((lat * Math.PI) / 180);
  return [lng - dLng, lat - dLat, lng + dLng, lat + dLat];
}

/**
 * The server resolves the pin itself; a client osm_anchor that disagrees is ignored. Indoor pins match the same
 * building and floor (or a missing floor on either side). Outdoor pins match within 25 m, except reports on
 * upper floors, which are not at street level however close their footprint is.
 */
export async function findDuplicates(config: Config, query: DuplicatesQuery, now = Date.now()): Promise<{ candidates: DuplicateCandidate[] }> {
  const point: Position = [query.lng, query.lat];
  const spot = resolvePoint(point);
  if (!spot.inside_campus) return { candidates: [] };
  const indoor = isIndoor(spot.snap_type) && spot.osm_anchor !== null;
  const floor = query.floor ?? null;
  const rows = await findDuplicateCandidates(config.DB, {
    categories: relatedCategories(query.category),
    resolvedSince: new Date(now - DEDUPE.resolvedWindowDays * DAY_MS),
    where: indoor ? { anchor: spot.osm_anchor! } : { box: boxAround(point, DEDUPE.radiusM) },
  });

  const ranked = rows
    .map((row) => {
      const distance = metres(point, [row.longitude, row.latitude]);
      const sameFloor = floor !== null && row.floorLevel === floor;
      const floorOk = floor === null || row.floorLevel === null || sameFloor;
      const match = indoor ? floorOk : distance <= DEDUPE.radiusM && (row.floorLevel ?? 0) === 0;
      return { row, distance, sameFloor, match };
    })
    .filter((c) => c.match)
    .sort((a, b) =>
      indoor
        ? Number(b.sameFloor) - Number(a.sameFloor) || b.row.observationCount - a.row.observationCount
        : a.distance - b.distance,
    )
    .slice(0, DEDUPE.max);

  const candidates = await Promise.all(
    ranked.map(async ({ row, distance, sameFloor }) => ({
      publicId: row.publicId, title: row.title, category: row.category, status: row.status,
      locationName: locationNameOf(row.asset), floorLevel: row.floorLevel,
      distanceM: indoor ? null : Math.round(distance),
      floorMatch: indoor ? (sameFloor ? ('same_floor' as const) : ('floor_unknown' as const)) : null,
      observationCount: row.observationCount, createdAt: row.createdAt.getTime(),
      thumbnailUrl: row.primaryImageKey && row.moderationState === 'published' ? await mediaUrl(config, row.primaryImageKey) : null,
    })),
  );
  return { candidates };
}
