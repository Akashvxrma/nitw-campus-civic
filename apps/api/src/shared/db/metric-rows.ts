// The one definition of "an issue that counts" for public statistics: not rejected, not merged away,
// and not archived without ever being fixed (duplicates, spam, bad locations).
import type { D1Database } from '@cloudflare/workers-types';
import { and, eq, isNotNull, isNull, ne, or, type SQL } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/d1';
import { issues, spatialAssets } from './schema';

export const counted: SQL = and(
  ne(issues.moderationState, 'rejected'),
  isNull(issues.mergedIntoIssueId),
  or(ne(issues.status, 'Archived'), isNotNull(issues.resolvedAt)),
)!;

const metricColumns = {
  zoneCode: issues.zoneCode, category: issues.category, status: issues.status, createdAt: issues.createdAt,
  acknowledgedAt: issues.acknowledgedAt, resolvedAt: issues.resolvedAt, verifiedAt: issues.verifiedAt,
  reopenCount: issues.reopenCount, slaDueAt: issues.slaDueAt, slaPausedUntil: issues.slaPausedUntil,
};

export const findMetricRows = (db: D1Database) => drizzle(db).select(metricColumns).from(issues).where(counted);
export type MetricRow = Awaited<ReturnType<typeof findMetricRows>>[number];

export const assetNameColumns = {
  osmAnchor: spatialAssets.osmAnchor, assetType: spatialAssets.assetType, zoneCode: spatialAssets.zoneCode,
  osmName: spatialAssets.osmName, overrideName: spatialAssets.overrideName,
};

/** Metric columns plus what a profile lists. No author, reporter or free-text description. */
export function findProfileRows(db: D1Database, where: SQL) {
  return drizzle(db)
    .select({
      ...metricColumns,
      publicId: issues.publicId, title: issues.title, severity: issues.severity, floorLevel: issues.floorLevel,
      osmAnchor: issues.osmAnchor, observationCount: issues.observationCount, asset: assetNameColumns,
    })
    .from(issues)
    .leftJoin(spatialAssets, eq(issues.osmAnchor, spatialAssets.osmAnchor))
    .where(and(counted, where));
}
export type ProfileRow = Awaited<ReturnType<typeof findProfileRows>>[number];
