// FR-14 to FR-16 writes. Each is one guarded D1 batch (see shared/db/guarded.ts): all of it lands, or none.
import type { D1Database, D1PreparedStatement } from '@cloudflare/workers-types';
import { VERIFY, type ArchiveReason } from '@nitw/shared';
import { releasePause } from '../../shared/db/sla-sql';
import { both, insertWhere, rowExists, type Condition, type EvidenceRow, type HistoryRow, type ReportRow } from '../../shared/db/guarded';

const HOUR_MS = 3600_000;

/** SQLite evaluates SET expressions against the old row, so reopen_count + 1 is the new count. Params: sla_due_at, now (window start), now. */
const REOPEN_SET = `status = 'Reopened', reopen_count = reopen_count + 1, resolution_cycle = resolution_cycle + 1,
  sla_due_at = ?, sla_started_at = ?, sla_paused_until = NULL, sla_pause_reason = NULL, waiting_parts_eta = NULL, verified_at = NULL, pending_photo_proof = 0, updated_at = ?,
  chronic_reopen = CASE WHEN reopen_count + 1 >= ${VERIFY.chronicAt} THEN 1 ELSE chronic_reopen END,
  escalation_tier = MAX(escalation_tier, CASE WHEN reopen_count + 1 >= ${VERIFY.chronicAt} THEN 3 ELSE 2 END)`;

const inState = (issueId: string, status: string, cycle: number): Condition => ({
  sql: 'EXISTS (SELECT 1 FROM issues WHERE id = ? AND status = ? AND resolution_cycle = ?)',
  params: [issueId, status, cycle],
});
const unapproved = ({ id, approverId }: Approval): Condition => ({
  sql: 'EXISTS (SELECT 1 FROM emergency_overrides WHERE id = ? AND approved_by IS NULL AND requested_by <> ?)',
  params: [id, approverId],
});
const chronic = (issueId: string): Condition => ({ sql: `EXISTS (SELECT 1 FROM issues WHERE id = ? AND reopen_count >= ${VERIFY.chronicAt})`, params: [issueId] });

/** The second moderator's approval of an emergency override, applied with the resolution it unlocks. */
export type Approval = { id: string; approverId: string };

export type TransitionKind =
  | { kind: 'plain'; to: string }
  | { kind: 'resolve'; resolverId: string; pendingPhotoProof: boolean; report: ReportRow; evidence: EvidenceRow[]; override?: Approval }
  | { kind: 'archive'; reason: ArchiveReason }
  | { kind: 'reopen'; slaDueAt: number; escalation: HistoryRow };

function setClause(t: TransitionKind, now: number): { sql: string; params: unknown[] } {
  // Any staff action counts as the first acknowledgement (SLA, Part 5).
  const ack = { sql: 'updated_at = ?, acknowledged_at = COALESCE(acknowledged_at, ?)', params: [now, now] };
  if (t.kind === 'reopen') return { sql: `${REOPEN_SET}, acknowledged_at = COALESCE(acknowledged_at, ?)`, params: [t.slaDueAt, now, now, now] };
  if (t.kind === 'archive') return { sql: `status = 'Archived', archive_reason = ?, ${ack.sql}`, params: [t.reason, ...ack.params] };
  if (t.kind === 'resolve') {
    return {
      sql: `status = 'Resolved', resolved_at = ?, resolved_by_user_id = ?, verified_count = 0, disputed_count = 0, verified_at = NULL, pending_photo_proof = ?, ${ack.sql}`,
      params: [now, t.resolverId, Number(t.pendingPhotoProof), ...ack.params],
    };
  }
  return { sql: `status = ?, ${ack.sql}`, params: [t.to, ...ack.params] };
}

/** Alerts written with the same guard as the change they announce. */
export type Alerts = (guard: Condition) => D1PreparedStatement[];
const noAlerts: Alerts = () => [];

/** The history row is the guard: it lands only if the issue is still in (from, cycle). False means a lost race. */
export async function applyTransition(db: D1Database, history: HistoryRow, cycle: number, change: TransitionKind, alerts: Alerts = noAlerts): Promise<boolean> {
  const guard = rowExists('status_history', history.id);
  const set = setClause(change, history.created_at);
  // Any move ends a WAITING_PARTS pause; a reopen starts a new window instead.
  const release = change.kind === 'reopen' ? null : releasePause(history.created_at);
  const override = change.kind === 'resolve' ? change.override : undefined;
  const current = inState(history.issue_id, history.from_status ?? '', cycle);
  const statements: D1PreparedStatement[] = [
    insertWhere(db, 'status_history', history, override ? both(current, unapproved(override)) : current),
    db
      .prepare(`UPDATE issues SET ${set.sql}${release ? `, ${release.sql}` : ''} WHERE id = ? AND ${guard.sql}`)
      .bind(...set.params, ...(release?.params ?? []), history.issue_id, ...guard.params),
  ];
  if (change.kind === 'resolve') {
    statements.push(insertWhere(db, 'issue_reports', change.report, guard), ...change.evidence.map((row) => insertWhere(db, 'evidence_media', row, guard)));
  }
  if (override) {
    statements.push(
      db
        .prepare(`UPDATE emergency_overrides SET approved_by = ?, approved_at = ? WHERE id = ? AND ${guard.sql}`)
        .bind(override.approverId, history.created_at, override.id, ...guard.params),
    );
  }
  if (change.kind === 'reopen') statements.push(insertWhere(db, 'status_history', change.escalation, both(guard, chronic(history.issue_id))));
  statements.push(...alerts(guard));
  const [first] = await db.batch(statements);
  return first?.meta.changes === 1;
}

export type VoteRow = {
  id: string; issue_id: string; resolution_cycle: number; user_id: string; verdict: 'VERIFIED' | 'STILL_BROKEN';
  comment: null; evidence_media_id: null; created_at: number;
};
export type VoteWrite = {
  vote: VoteRow;
  isCreator: boolean;
  /** VERIFIED: the milestone history row, written only if this vote crosses the threshold. */
  verified?: HistoryRow;
  /** STILL_BROKEN: the note, and the rows written only if this vote triggers the auto-reopen. */
  dispute?: { report: ReportRow; reopened: HistoryRow; escalation: HistoryRow; slaDueAt: number; alerts: Alerts };
};

/** The vote row is the guard (unique per issue, cycle and user). False means the issue left Resolved meanwhile. */
export async function applyVote(db: D1Database, { vote, isCreator, verified, dispute }: VoteWrite): Promise<boolean> {
  const { issue_id: issueId, resolution_cycle: cycle, created_at: now } = vote;
  const guard = rowExists('verifications', vote.id);
  const counter = vote.verdict === 'VERIFIED' ? 'verified_count' : 'disputed_count';
  const statements: D1PreparedStatement[] = [
    insertWhere(db, 'verifications', vote, inState(issueId, 'Resolved', cycle)),
    db.prepare(`UPDATE issues SET ${counter} = ${counter} + 1, updated_at = ? WHERE id = ? AND ${guard.sql}`).bind(now, issueId, ...guard.params),
  ];
  if (verified) {
    statements.push(
      db
        .prepare(
          `UPDATE issues SET verified_at = ? WHERE id = ? AND status = 'Resolved' AND resolution_cycle = ? AND verified_at IS NULL
           AND (verified_count >= ? OR (? = 1 AND ? >= resolved_at + ? AND disputed_count = 0)) AND ${guard.sql}`,
        )
        .bind(now, issueId, cycle, VERIFY.verifiedAt, Number(isCreator), now, VERIFY.creatorAfterHours * HOUR_MS, ...guard.params),
      insertWhere(db, 'status_history', verified, both(guard, { sql: 'EXISTS (SELECT 1 FROM issues WHERE id = ? AND verified_at = ?)', params: [issueId, now] })),
    );
  }
  if (dispute) {
    const reopenedHere = both(guard, inState(issueId, 'Reopened', cycle + 1));
    statements.push(
      insertWhere(db, 'issue_reports', dispute.report, guard),
      db
        .prepare(`UPDATE issues SET ${REOPEN_SET} WHERE id = ? AND status = 'Resolved' AND resolution_cycle = ? AND disputed_count >= ? AND ? <= resolved_at + ? AND ${guard.sql}`)
        .bind(dispute.slaDueAt, now, now, issueId, cycle, VERIFY.disputedAt, now, VERIFY.disputeWindowDays * 24 * HOUR_MS, ...guard.params),
      insertWhere(db, 'status_history', dispute.reopened, reopenedHere),
      insertWhere(db, 'status_history', dispute.escalation, both(reopenedHere, chronic(issueId))),
      ...dispute.alerts(reopenedHere),
    );
  }
  const [first] = await db.batch(statements);
  return first?.meta.changes === 1;
}
