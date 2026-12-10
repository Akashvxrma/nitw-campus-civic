// Conditional multi-statement writes for D1. A batch is one transaction but cannot branch, so the first
// statement inserts a row with a fresh random id only if a precondition holds, and every later statement
// runs only if that row exists. A request that lost a race therefore writes nothing at all.
import type { D1Database, D1PreparedStatement } from '@cloudflare/workers-types';

export type Condition = { sql: string; params: unknown[] };
type Value = string | number | boolean | null | undefined | Date;

const toSql = (v: Value) => (v instanceof Date ? v.getTime() : typeof v === 'boolean' ? Number(v) : (v ?? null));

/** Table and column names come from code, never input; every value is bound. */
export function insertWhere(db: D1Database, table: string, row: Record<string, Value>, condition: Condition): D1PreparedStatement {
  const columns = Object.keys(row);
  return db
    .prepare(`INSERT INTO ${table} (${columns.join(', ')}) SELECT ${columns.map(() => '?').join(', ')} WHERE ${condition.sql}`)
    .bind(...Object.values(row).map(toSql), ...condition.params);
}

/** True when the row inserted as the batch's guard exists, i.e. the precondition held. */
export const rowExists = (table: 'status_history' | 'issue_reports' | 'verifications', id: string): Condition => ({
  sql: `EXISTS (SELECT 1 FROM ${table} WHERE id = ?)`,
  params: [id],
});

export const both = (a: Condition, b: Condition): Condition => ({ sql: `(${a.sql}) AND (${b.sql})`, params: [...a.params, ...b.params] });

/** D1 surfaces SQLite's message on the error or its cause, e.g. "UNIQUE constraint failed: t.a, t.b". */
export function isUniqueViolation(error: unknown, column: string): boolean {
  const text = `${String(error)} ${String((error as Error | undefined)?.cause)}`;
  return text.includes('UNIQUE constraint failed') && text.includes(column);
}

export type HistoryRow = {
  id: string; issue_id: string; event_type: string; from_status: string | null; to_status: string | null;
  note: string | null; actor_role: string | null; actor_label: string; created_at: number;
};
export type ReportRow = {
  id: string; issue_id: string; author_user_id: string | null; is_pseudonymous: boolean; author_label: string;
  kind: string; body: string | null; severity_vote: string | null; reporter_hmac: string | null; created_at: number;
};
export type EvidenceRow = {
  id: string; issue_id: string; report_id: string | null; storage_key: string; public_url: string; media_type: string; phase: string;
  bytes: number; width: number | null; height: number | null; redacted_client_side: boolean; created_at: number;
};
