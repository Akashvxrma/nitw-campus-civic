import type { D1Database, D1PreparedStatement } from '@cloudflare/workers-types';
import type { Category, IssueStatus } from '@nitw/shared';
import { and, eq, inArray, isNull, ne, notInArray } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/d1';
import { issues, spatialAssets } from '../../shared/db/schema';
import { insertWhere, rowExists, type Condition, type HistoryRow } from '../../shared/db/guarded';
import { notifyStatement } from '../../shared/db/notify';

/** null = no restriction (moderators). Resolvers always carry both lists. */
export type Scope = { zones: string[] | null; categories: string[] | null };
export type QueueFilter = { status?: IssueStatus; category?: Category; zone?: string };

export function findQueue(db: D1Database, scope: Scope, filter: QueueFilter) {
  return drizzle(db)
    .select({ issue: issues, asset: { osmAnchor: spatialAssets.osmAnchor, assetType: spatialAssets.assetType, zoneCode: spatialAssets.zoneCode, osmName: spatialAssets.osmName, overrideName: spatialAssets.overrideName } })
    .from(issues)
    .leftJoin(spatialAssets, eq(issues.osmAnchor, spatialAssets.osmAnchor))
    .where(
      and(
        isNull(issues.mergedIntoIssueId),
        ne(issues.moderationState, 'rejected'),
        scope.zones ? inArray(issues.zoneCode, scope.zones) : undefined,
        scope.categories ? inArray(issues.category, scope.categories as Category[]) : undefined,
        filter.status ? eq(issues.status, filter.status) : notInArray(issues.status, ['Resolved', 'Archived']),
        filter.category ? eq(issues.category, filter.category) : undefined,
        filter.zone ? eq(issues.zoneCode, filter.zone) : undefined,
      ),
    );
}

export function findByPublicIds(db: D1Database, publicIds: string[]) {
  return drizzle(db).select().from(issues).where(inArray(issues.publicId, publicIds));
}

/** All in one batch; each issue has its own guard, so one that moved meanwhile is skipped, not half-written. */
export async function acknowledgeAll(db: D1Database, histories: HistoryRow[]): Promise<boolean[]> {
  const perIssue = histories.map((history): D1PreparedStatement[] => {
    const guard = rowExists('status_history', history.id);
    const now = history.created_at;
    return [
      insertWhere(db, 'status_history', history, { sql: "EXISTS (SELECT 1 FROM issues WHERE id = ? AND status = 'Open' AND merged_into_issue_id IS NULL)", params: [history.issue_id] }),
      db.prepare(`UPDATE issues SET status = 'Acknowledged', acknowledged_at = COALESCE(acknowledged_at, ?), updated_at = ? WHERE id = ? AND ${guard.sql}`).bind(now, now, history.issue_id, ...guard.params),
      notifyStatement(db, ['WATCHERS'], { issueId: history.issue_id, type: 'STATUS_CHANGE', title: 'Your campus issue was acknowledged', body: 'A resolver has picked it up.', now }, guard),
    ];
  });
  const results = await db.batch(perIssue.flat());
  return histories.map((_, i) => results[i * 3]?.meta.changes === 1);
}

/** The history row is the guard: it lands only while `condition` still holds, and the rest follows it. */
export async function guardedChange(
  db: D1Database,
  history: HistoryRow,
  condition: Condition,
  update: { sql: string; params: unknown[] },
  extra: (guard: Condition) => D1PreparedStatement[] = () => [],
): Promise<boolean> {
  const guard = rowExists('status_history', history.id);
  const [first] = await db.batch([
    insertWhere(db, 'status_history', history, condition),
    db.prepare(`UPDATE issues SET ${update.sql} WHERE id = ? AND ${guard.sql}`).bind(...update.params, history.issue_id, ...guard.params),
    ...extra(guard),
  ]);
  return first?.meta.changes === 1;
}
