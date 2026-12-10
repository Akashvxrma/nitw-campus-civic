import type { D1Database } from '@cloudflare/workers-types';
import { eq } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/d1';
import { issues } from '../../shared/db/schema';
import { insertWhere, rowExists, type EvidenceRow, type HistoryRow, type ReportRow } from '../../shared/db/guarded';

export type NewObservation = { report: ReportRow; evidence: EvidenceRow[]; history: HistoryRow };

/**
 * One transaction: the observation row (guarded on the issue still taking observations, and unique per
 * voter via issue_reports_issue_voter_uq), then the counter, evidence and history only if it landed.
 * Returns false when the issue no longer accepts observations.
 */
export async function insertObservation(db: D1Database, { report, evidence, history }: NewObservation): Promise<boolean> {
  const guard = rowExists('issue_reports', report.id);
  const [inserted] = await db.batch([
    insertWhere(db, 'issue_reports', report, {
      sql: "EXISTS (SELECT 1 FROM issues WHERE id = ? AND status NOT IN ('Resolved', 'Archived') AND merged_into_issue_id IS NULL)",
      params: [report.issue_id],
    }),
    db
      .prepare(`UPDATE issues SET observation_count = observation_count + 1, last_observed_at = ?, updated_at = ? WHERE id = ? AND ${guard.sql}`)
      .bind(report.created_at, report.created_at, report.issue_id, ...guard.params),
    ...evidence.map((row) => insertWhere(db, 'evidence_media', row, guard)),
    insertWhere(db, 'status_history', history, guard),
  ]);
  return inserted?.meta.changes === 1;
}

export async function observationCount(db: D1Database, issueId: string) {
  const [row] = await drizzle(db).select({ count: issues.observationCount }).from(issues).where(eq(issues.id, issueId));
  return row?.count ?? 0;
}
