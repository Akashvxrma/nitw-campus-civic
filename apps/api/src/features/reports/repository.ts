import type { D1Database } from '@cloudflare/workers-types';
import { topicOf, type ReportTopic } from '@nitw/shared';
import { and, asc, eq, gt, inArray, or, type SQL } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/d1';
import { assetNameColumns, counted } from '../../shared/db/metric-rows';
import { issues, spatialAssets } from '../../shared/db/schema';

function inTopic(topic: ReportTopic): SQL {
  const { categories, zones } = topicOf(topic);
  return and(counted, inArray(issues.category, [...categories]), zones ? inArray(issues.zoneCode, [...zones]) : undefined)!;
}

export function findTopicRows(db: D1Database, topic: ReportTopic) {
  return drizzle(db)
    .select({ zoneCode: issues.zoneCode, status: issues.status, osmAnchor: issues.osmAnchor, asset: assetNameColumns })
    .from(issues)
    .leftJoin(spatialAssets, eq(issues.osmAnchor, spatialAssets.osmAnchor))
    .where(inTopic(topic));
}

export type Cursor = { createdAt: Date; id: string };

/** Keyset page over (created_at, id), oldest first. `id` only drives the cursor and is never exported. */
export function findExportPage(db: D1Database, topic: ReportTopic, after: Cursor | null, limit: number) {
  const next = after ? or(gt(issues.createdAt, after.createdAt), and(eq(issues.createdAt, after.createdAt), gt(issues.id, after.id))) : undefined;
  return drizzle(db)
    .select({
      id: issues.id, publicId: issues.publicId, category: issues.category, zoneCode: issues.zoneCode, floorLevel: issues.floorLevel,
      status: issues.status, severity: issues.severity, observationCount: issues.observationCount, verifiedCount: issues.verifiedCount,
      disputedCount: issues.disputedCount, createdAt: issues.createdAt, acknowledgedAt: issues.acknowledgedAt, resolvedAt: issues.resolvedAt,
      updatedAt: issues.updatedAt, slaStartedAt: issues.slaStartedAt, slaDueAt: issues.slaDueAt, slaPausedUntil: issues.slaPausedUntil,
      escalationTier: issues.escalationTier, asset: assetNameColumns,
    })
    .from(issues)
    .leftJoin(spatialAssets, eq(issues.osmAnchor, spatialAssets.osmAnchor))
    .where(and(inTopic(topic), next))
    .orderBy(asc(issues.createdAt), asc(issues.id))
    .limit(limit);
}
