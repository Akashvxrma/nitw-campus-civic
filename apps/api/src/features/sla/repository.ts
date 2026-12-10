import type { D1Database } from '@cloudflare/workers-types';
import { SLA, type Category } from '@nitw/shared';
import { insertWhere, rowExists, type HistoryRow } from '../../shared/db/guarded';
import { escalationLogStatement, notifyStatement, type Notice } from '../../shared/db/notify';

export type Overdue = {
  id: string; public_id: string; title: string; zone_code: string; category: Category; escalation_tier: number;
  started_at: number; sla_due_at: number;
};

// FR-24: still open, not merged or rejected, and not inside a WAITING_PARTS pause. ?1 is now.
const LIVE = `status NOT IN ('Resolved', 'Archived') AND merged_into_issue_id IS NULL AND moderation_state <> 'rejected'
  AND (sla_paused_until IS NULL OR sla_paused_until <= ?1)`;
const past = (share: number) => `?1 >= sla_due_at + (sla_due_at - COALESCE(sla_started_at, created_at)) * ${share - 1}`;

/** Only issues owed a higher tier than they have, so reruns find nothing. */
export async function findOwedEscalation(db: D1Database, now: number, limit: number): Promise<Overdue[]> {
  const { results } = await db
    .prepare(
      `SELECT id, public_id, title, zone_code, category, escalation_tier, COALESCE(sla_started_at, created_at) AS started_at, sla_due_at
       FROM issues WHERE ${LIVE} AND sla_due_at IS NOT NULL
         AND ((escalation_tier < 2 AND ${past(SLA.escalateAt[2])}) OR (escalation_tier < 3 AND ${past(SLA.escalateAt[3])}))
       ORDER BY sla_due_at LIMIT ?2`,
    )
    .bind(now, limit)
    .all<Overdue>();
  return results;
}

export type Escalation = { history: HistoryRow; tier: number; contactId: string | null; channel: string; notice: Notice };

/** One batch, guarded on the issue still being below this tier: (issue, tier) can only happen once. */
export async function applyEscalation(db: D1Database, { history, tier, contactId, channel, notice }: Escalation): Promise<boolean> {
  const guard = rowExists('status_history', history.id);
  const [first] = await db.batch([
    insertWhere(db, 'status_history', history, {
      sql: `EXISTS (SELECT 1 FROM issues WHERE id = ? AND escalation_tier < ? AND status NOT IN ('Resolved', 'Archived')
        AND (sla_paused_until IS NULL OR sla_paused_until <= ?))`,
      params: [history.issue_id, tier, history.created_at],
    }),
    db.prepare(`UPDATE issues SET escalation_tier = ?, updated_at = ? WHERE id = ? AND ${guard.sql}`).bind(tier, history.created_at, history.issue_id, ...guard.params),
    ...(contactId ? [escalationLogStatement(db, { issueId: history.issue_id, contactId, tier, channel, triggeredBy: 'AUTO_SLA', now: history.created_at }, guard)] : []),
    notifyStatement(db, ['RESOLVERS', 'WATCHERS'], notice, guard),
  ]);
  return first?.meta.changes === 1;
}
