import type { D1Database } from '@cloudflare/workers-types';
import { eq, inArray } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/d1';
import { linkAnalysis } from '../ai/repository';
import { evidenceMedia, issueReports, issues, reporterIdentityEscrow, statusHistory, users } from '../../shared/db/schema';

export async function findIssueById(db: D1Database, id: string) {
  const [row] = await drizzle(db).select({ publicId: issues.publicId }).from(issues).where(eq(issues.id, id));
  return row;
}

export async function findEvidenceKeys(db: D1Database, issueId: string) {
  return drizzle(db).select({ key: evidenceMedia.storageKey }).from(evidenceMedia).where(eq(evidenceMedia.issueId, issueId));
}

export async function isAnyKeyAttached(db: D1Database, keys: string[]) {
  if (!keys.length) return false;
  const rows = await drizzle(db).select({ id: evidenceMedia.id }).from(evidenceMedia).where(inArray(evidenceMedia.storageKey, keys)).limit(1);
  return rows.length > 0;
}

export async function findDisplayName(db: D1Database, userId: string) {
  const [row] = await drizzle(db).select({ name: users.displayName }).from(users).where(eq(users.id, userId));
  return row?.name;
}

export type NewIssue = {
  issue: typeof issues.$inferInsert & { id: string };
  report: typeof issueReports.$inferInsert & { id: string };
  evidence: (typeof evidenceMedia.$inferInsert)[];
  history: typeof statusHistory.$inferInsert;
  escrow: typeof reporterIdentityEscrow.$inferInsert | null;
  /** FR-17: the suggestion this draft used, claimed in the same batch. */
  analysis?: Parameters<typeof linkAnalysis>[1] | null;
};

/** One D1 batch: every row lands or none does. */
export async function insertIssue(db: D1Database, { issue, report, evidence, history, escrow, analysis }: NewIssue) {
  const d = drizzle(db);
  await d.batch([
    d.insert(issues).values(issue),
    d.insert(issueReports).values(report),
    d.insert(statusHistory).values(history),
    ...evidence.map((row) => d.insert(evidenceMedia).values(row)),
    ...(escrow ? [d.insert(reporterIdentityEscrow).values(escrow).onConflictDoNothing()] : []),
    ...(analysis ? [linkAnalysis(db, analysis)] : []),
  ]);
}
