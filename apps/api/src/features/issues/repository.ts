import type { D1Database } from '@cloudflare/workers-types';
import type { Category, MapQuery } from '@nitw/shared';
import { and, between, count, desc, eq, gte, inArray, isNull, ne, or, sql, type SQLWrapper } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/d1';
import { issues, spatialAssets } from '../../shared/db/schema';

export const MAP_LIMIT = 500;

// A flagged issue stays listed (FR-27 hides its media, not the complaint); rejected and merged ones do not.
const visible = and(ne(issues.moderationState, 'rejected'), isNull(issues.mergedIntoIssueId));

// instr() rather than LIKE: no wildcard escaping, and D1 caps LIKE patterns at 50 bytes.
const mentions = (column: SQLWrapper, needle: string) => sql`instr(lower(coalesce(${column}, '')), ${needle}) > 0`;

/** Public columns only: no description, author or reporter identifiers leave the database. */
export function findForMap(db: D1Database, { zone, category, status, severity, q }: MapQuery) {
  const needle = q?.toLowerCase();
  return drizzle(db)
    .select({
      issue: {
        publicId: issues.publicId,
        title: issues.title,
        category: issues.category,
        status: issues.status,
        severity: issues.severity,
        zoneCode: issues.zoneCode,
        osmAnchor: issues.osmAnchor,
        floorLevel: issues.floorLevel,
        roomLabel: issues.roomLabel,
        latitude: issues.latitude,
        longitude: issues.longitude,
        observationCount: issues.observationCount,
        updatedAt: issues.updatedAt,
      },
      asset: {
        osmAnchor: spatialAssets.osmAnchor,
        assetType: spatialAssets.assetType,
        zoneCode: spatialAssets.zoneCode,
        osmName: spatialAssets.osmName,
        overrideName: spatialAssets.overrideName,
      },
    })
    .from(issues)
    .leftJoin(spatialAssets, eq(issues.osmAnchor, spatialAssets.osmAnchor))
    .where(
      and(
        visible,
        status ? eq(issues.status, status) : ne(issues.status, 'Archived'),
        zone ? eq(issues.zoneCode, zone) : undefined,
        category ? eq(issues.category, category) : undefined,
        severity ? eq(issues.severity, severity) : undefined,
        needle
          ? or(
              mentions(issues.publicId, needle),
              mentions(issues.title, needle),
              mentions(issues.roomLabel, needle),
              mentions(spatialAssets.osmName, needle),
              mentions(spatialAssets.overrideName, needle),
              mentions(spatialAssets.aliases, needle),
            )
          : undefined,
      ),
    )
    .orderBy(desc(issues.updatedAt))
    .limit(MAP_LIMIT);
}

type CandidateFilter = {
  categories: Category[];
  resolvedSince: Date;
  /** Indoor: the building. Outdoor: a bounding box around the pin; the exact radius is checked in the service. */
  where: { anchor: string } | { box: [west: number, south: number, east: number, north: number] };
};

/** FR-11: same (or linked) category, active or resolved recently, near the pin. Bounded; the service ranks. */
export function findDuplicateCandidates(db: D1Database, { categories, resolvedSince, where }: CandidateFilter) {
  return drizzle(db)
    .select({
      publicId: issues.publicId, title: issues.title, category: issues.category, status: issues.status, osmAnchor: issues.osmAnchor,
      floorLevel: issues.floorLevel, latitude: issues.latitude, longitude: issues.longitude, observationCount: issues.observationCount,
      createdAt: issues.createdAt, primaryImageKey: issues.primaryImageKey, moderationState: issues.moderationState,
      asset: { osmAnchor: spatialAssets.osmAnchor, assetType: spatialAssets.assetType, zoneCode: spatialAssets.zoneCode, osmName: spatialAssets.osmName, overrideName: spatialAssets.overrideName },
    })
    .from(issues)
    .leftJoin(spatialAssets, eq(issues.osmAnchor, spatialAssets.osmAnchor))
    .where(
      and(
        visible,
        inArray(issues.category, categories),
        ne(issues.status, 'Archived'),
        or(ne(issues.status, 'Resolved'), gte(issues.resolvedAt, resolvedSince)),
        'anchor' in where
          ? eq(issues.osmAnchor, where.anchor)
          : and(between(issues.latitude, where.box[1], where.box[3]), between(issues.longitude, where.box[0], where.box[2])),
      ),
    )
    .orderBy(desc(issues.observationCount))
    .limit(50);
}

export function countByZoneAndStatus(db: D1Database) {
  return drizzle(db)
    .select({ zone: issues.zoneCode, status: issues.status, count: count() })
    .from(issues)
    .where(visible)
    .groupBy(issues.zoneCode, issues.status);
}
