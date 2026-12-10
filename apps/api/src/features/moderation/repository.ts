// FR-27 writes. Each is one guarded D1 batch keyed on a fresh row id (see shared/db/guarded.ts).
import type { D1Database, D1PreparedStatement } from '@cloudflare/workers-types';
import { FLAG_THRESHOLD, type ArchiveReason, type FlagReason } from '@nitw/shared';
import { insertWhere, type Condition, type HistoryRow } from '../../shared/db/guarded';
import { releasePause } from '../../shared/db/sla-sql';

const exists = (table: 'issue_flags' | 'status_history', id: string): Condition => ({ sql: `EXISTS (SELECT 1 FROM ${table} WHERE id = ?)`, params: [id] });
const LIVE = "moderation_state <> 'rejected' AND merged_into_issue_id IS NULL";

export type FlagRow = { id: string; issue_id: string; reporter_hmac: string; reason: FlagReason; note: string | null; created_at: number };

/** The flag, then (only if it is the one that reaches the threshold) the hidden state and its history row. */
export async function insertFlag(db: D1Database, flag: FlagRow, hidden: HistoryRow): Promise<boolean> {
  const guard = exists('status_history', hidden.id);
  const [inserted] = await db.batch([
    insertWhere(db, 'issue_flags', flag, { sql: `EXISTS (SELECT 1 FROM issues WHERE id = ? AND ${LIVE})`, params: [flag.issue_id] }),
    insertWhere(db, 'status_history', hidden, {
      sql: `EXISTS (SELECT 1 FROM issue_flags WHERE id = ?) AND EXISTS (SELECT 1 FROM issues WHERE id = ? AND moderation_state = 'published')
        AND (SELECT count(*) FROM issue_flags WHERE issue_id = ? AND reviewed_at IS NULL) >= ?`,
      params: [flag.id, flag.issue_id, flag.issue_id, FLAG_THRESHOLD],
    }),
    db.prepare(`UPDATE issues SET moderation_state = 'flagged' WHERE id = ? AND ${guard.sql}`).bind(flag.issue_id, ...guard.params),
  ]);
  return inserted?.meta.changes === 1;
}

export type ActionRow = {
  id: string; issue_id: string; moderator_user_id: string; action: 'restore' | 'reject' | 'suspend' | 'merge';
  reason_code: ArchiveReason | null; note: string | null; created_at: number;
};

const reviewFlags = (db: D1Database, issueId: string, now: number, guard: Condition) =>
  db.prepare(`UPDATE issue_flags SET reviewed_at = ? WHERE issue_id = ? AND reviewed_at IS NULL AND ${guard.sql}`).bind(now, issueId, ...guard.params);

async function decide(db: D1Database, history: HistoryRow, when: Condition, action: ActionRow, update: (guard: Condition) => D1PreparedStatement) {
  const guard = exists('status_history', history.id);
  const [first] = await db.batch([
    insertWhere(db, 'status_history', history, when),
    update(guard),
    reviewFlags(db, history.issue_id, history.created_at, guard),
    insertWhere(db, 'moderation_actions', action, guard),
  ]);
  return first?.meta.changes === 1;
}

export const restoreIssue = (db: D1Database, history: HistoryRow, action: ActionRow) =>
  decide(
    db,
    history,
    {
      sql: `EXISTS (SELECT 1 FROM issues WHERE id = ? AND ${LIVE} AND (moderation_state = 'flagged'
        OR EXISTS (SELECT 1 FROM issue_flags f WHERE f.issue_id = issues.id AND f.reviewed_at IS NULL)))`,
      params: [history.issue_id],
    },
    action,
    (guard) => db.prepare(`UPDATE issues SET moderation_state = 'published' WHERE id = ? AND ${guard.sql}`).bind(history.issue_id, ...guard.params),
  );

/** FR-27: archived with a reason code and hidden from the public; nothing is deleted. */
export function rejectIssue(db: D1Database, history: HistoryRow, action: ActionRow) {
  const release = releasePause(history.created_at);
  return decide(
    db,
    history,
    { sql: `EXISTS (SELECT 1 FROM issues WHERE id = ? AND status = ? AND ${LIVE})`, params: [history.issue_id, history.from_status] },
    action,
    (guard) =>
      db
        .prepare(`UPDATE issues SET status = 'Archived', archive_reason = ?, moderation_state = 'rejected', updated_at = ?, ${release.sql} WHERE id = ? AND ${guard.sql}`)
        .bind(action.reason_code, history.created_at, ...release.params, history.issue_id, ...guard.params),
  );
}

export async function suspendUser(db: D1Database, userId: string, until: number, action: ActionRow) {
  await db.batch([
    db.prepare('UPDATE users SET is_suspended_until = MAX(COALESCE(is_suspended_until, 0), ?) WHERE id = ?').bind(until, userId),
    insertWhere(db, 'moderation_actions', action, { sql: '1 = 1', params: [] }),
  ]);
}
