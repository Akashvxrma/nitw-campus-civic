// FR-18's only data path: counted issues joined to zones and map assets. No people, reports or free text.
import type { D1Database } from '@cloudflare/workers-types';
import { and, desc, eq, gt, gte, notInArray, or, type SQL } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/d1';
import type { QueryIntent } from '@nitw/shared';
import { counted } from '../../shared/db/metric-rows';
import { issues, spatialAssets, zones } from '../../shared/db/schema';

const CLOSED = ['Resolved', 'Archived'] as const;

/** One fixed filter per intent; user input only ever arrives as bound values of enum or integer type. */
function intentFilter(intent: QueryIntent['intent'], since: Date, bounded: boolean): SQL | undefined {
  switch (intent) {
    case 'slowest_zones':
    case 'sla_compliance':
      return gte(issues.resolvedAt, since);
    case 'open_by_zone_category':
      return and(notInArray(issues.status, [...CLOSED]), bounded ? gte(issues.createdAt, since) : undefined);
    case 'weekly_trend':
      return or(gte(issues.createdAt, since), gte(issues.resolvedAt, since));
    case 'chronic_reopens':
      return and(gt(issues.reopenCount, 0), gte(issues.createdAt, since));
  }
}

export function findExploreRows(db: D1Database, { intent, zoneCode, category, days }: QueryIntent, since: Date) {
  return drizzle(db)
    .select({
      publicId: issues.publicId, zoneCode: issues.zoneCode, zoneName: zones.shortLabel, category: issues.category, status: issues.status,
      createdAt: issues.createdAt, acknowledgedAt: issues.acknowledgedAt, resolvedAt: issues.resolvedAt, verifiedAt: issues.verifiedAt,
      reopenCount: issues.reopenCount, slaDueAt: issues.slaDueAt, slaPausedUntil: issues.slaPausedUntil,
      osmName: spatialAssets.osmName, overrideName: spatialAssets.overrideName,
    })
    .from(issues)
    .leftJoin(zones, eq(issues.zoneCode, zones.zoneCode))
    .leftJoin(spatialAssets, eq(issues.osmAnchor, spatialAssets.osmAnchor))
    .where(
      and(
        counted,
        zoneCode ? eq(issues.zoneCode, zoneCode) : undefined,
        category ? eq(issues.category, category) : undefined,
        intentFilter(intent, since, days !== undefined),
      ),
    )
    .orderBy(desc(issues.createdAt));
}

export type ExploreRow = Awaited<ReturnType<typeof findExploreRows>>[number];
