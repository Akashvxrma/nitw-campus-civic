// FR-15 dual-moderator override: the pending request. Approval happens inside the resolution batch (repository.ts).
import type { D1Database } from '@cloudflare/workers-types';
import { ConflictError } from '@nitw/shared';
import { insertWhere, isUniqueViolation, type HistoryRow } from '../../shared/db/guarded';

export async function findOverride(db: D1Database, issueId: string, cycle: number) {
  return db
    .prepare(
      `SELECT o.id, o.requested_by AS requestedBy, u.display_name AS requesterName FROM emergency_overrides o
       JOIN users u ON u.id = o.requested_by WHERE o.issue_id = ? AND o.resolution_cycle = ? AND o.approved_by IS NULL`,
    )
    .bind(issueId, cycle)
    .first<{ id: string; requestedBy: string; requesterName: string }>();
}

type Request = { id: string; cycle: number; userId: string; note: string };

/** One request per issue and resolution cycle; its history row lands with it or not at all. */
export async function requestOverride(db: D1Database, request: Request, status: string, history: HistoryRow) {
  const row = {
    id: request.id, issue_id: history.issue_id, resolution_cycle: request.cycle, requested_by: request.userId,
    note: request.note, requested_at: history.created_at,
  };
  try {
    const [inserted] = await db.batch([
      insertWhere(db, 'emergency_overrides', row, {
        sql: 'EXISTS (SELECT 1 FROM issues WHERE id = ? AND status = ? AND resolution_cycle = ?)',
        params: [history.issue_id, status, request.cycle],
      }),
      insertWhere(db, 'status_history', history, { sql: 'EXISTS (SELECT 1 FROM emergency_overrides WHERE id = ?)', params: [request.id] }),
    ]);
    if (inserted?.meta.changes !== 1) throw new ConflictError('The issue changed while you were editing it. Reload and try again.');
  } catch (error) {
    if (isUniqueViolation(error, 'emergency_overrides.issue_id')) throw new ConflictError('An override request is already waiting. Reload and try again.');
    throw error;
  }
}
