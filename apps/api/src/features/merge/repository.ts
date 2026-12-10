// FR-13: one guarded D1 batch moves B into A. All of it lands, or none of it.
import type { D1Database } from '@cloudflare/workers-types';
import { insertWhere, type Condition, type HistoryRow } from '../../shared/db/guarded';
import { notifyStatement } from '../../shared/db/notify';
import { releasePause } from '../../shared/db/sla-sql';
import type { ActionRow } from '../moderation/repository';

export type Merge = {
  sourceId: string;
  targetId: string;
  /** On the source; it is the batch's guard. */
  sourceHistory: HistoryRow;
  targetHistory: HistoryRow;
  action: ActionRow;
  notice: { title: string; body: string };
};

export async function applyMerge(db: D1Database, { sourceId, targetId, sourceHistory, targetHistory, action, notice }: Merge): Promise<boolean> {
  const now = sourceHistory.created_at;
  const guard: Condition = { sql: 'EXISTS (SELECT 1 FROM status_history WHERE id = ?)', params: [sourceHistory.id] };
  const where = (sql: string, ...params: unknown[]) => db.prepare(`${sql} AND ${guard.sql}`).bind(...params, ...guard.params);
  const release = releasePause(now);
  const [first] = await db.batch([
    // Neither side may already be merged, so a chain can never close into a loop (A -> B -> A).
    insertWhere(db, 'status_history', sourceHistory, {
      sql: `EXISTS (SELECT 1 FROM issues WHERE id = ? AND status = ? AND merged_into_issue_id IS NULL AND moderation_state = 'published')
        AND EXISTS (SELECT 1 FROM issues WHERE id = ? AND status <> 'Archived' AND merged_into_issue_id IS NULL AND moderation_state <> 'rejected')`,
      params: [sourceId, sourceHistory.from_status, targetId],
    }),
    insertWhere(db, 'status_history', targetHistory, guard),
    // Before the reports move, while "watchers of B" still means B's people.
    notifyStatement(db, ['WATCHERS'], { issueId: sourceId, type: 'STATUS_CHANGE', ...notice, now }, guard),
    where(`UPDATE issues SET status = 'Archived', archive_reason = 'DUPLICATE', merged_into_issue_id = ?, updated_at = ?, ${release.sql} WHERE id = ?`, targetId, now, ...release.params, sourceId),
    // Issues merged into B earlier now point straight at A.
    where('UPDATE issues SET merged_into_issue_id = ? WHERE merged_into_issue_id = ?', targetId, sourceId),
    where('UPDATE issue_reports SET issue_id = ? WHERE issue_id = ?', targetId, sourceId),
    where('UPDATE evidence_media SET issue_id = ? WHERE issue_id = ?', targetId, sourceId),
    where('UPDATE issue_flags SET reviewed_at = ? WHERE issue_id = ? AND reviewed_at IS NULL', now, sourceId),
    // Distinct people: named rows by user, anonymous rows by their pseudonym; then one anonymous reporter who filed
    // several of the merged issues (same issues.reporter_hmac) is counted once.
    where(
      `UPDATE issues SET updated_at = ?1,
        observation_count = MAX(1,
          (SELECT count(DISTINCT COALESCE(author_user_id, reporter_hmac, id)) FROM issue_reports WHERE issue_id = ?2 AND kind IN ('initial_report', 'observation'))
          - (SELECT count(reporter_hmac) - count(DISTINCT reporter_hmac) FROM issues WHERE id = ?2 OR merged_into_issue_id = ?2)),
        last_observed_at = NULLIF(MAX(COALESCE(last_observed_at, 0), COALESCE((SELECT last_observed_at FROM issues WHERE id = ?3), 0)), 0),
        primary_image_key = COALESCE(primary_image_key, (SELECT primary_image_key FROM issues WHERE id = ?3))
       WHERE id = ?2`,
      now, targetId, sourceId,
    ),
    insertWhere(db, 'moderation_actions', action, guard),
  ]);
  return first?.meta.changes === 1;
}
