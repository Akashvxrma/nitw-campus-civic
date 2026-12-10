import type { D1Database } from '@cloudflare/workers-types';
import { and, asc, eq, inArray, or, sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/d1';
import { evidenceMedia, issueFlags, issueReports, issues, spatialAssets, statusHistory, verifications } from '../../shared/db/schema';

const assetColumns = {
  osmAnchor: spatialAssets.osmAnchor,
  assetType: spatialAssets.assetType,
  zoneCode: spatialAssets.zoneCode,
  osmName: spatialAssets.osmName,
  overrideName: spatialAssets.overrideName,
};

/** The full row, for services only; routes never return it as is (it holds reporter identifiers). */
export async function findIssueByPublicId(db: D1Database, publicId: string) {
  const [row] = await drizzle(db)
    .select({ issue: issues, asset: assetColumns })
    .from(issues)
    .leftJoin(spatialAssets, eq(issues.osmAnchor, spatialAssets.osmAnchor))
    .where(eq(issues.publicId, publicId));
  return row;
}

export async function findPublicId(db: D1Database, id: string) {
  const [row] = await drizzle(db).select({ publicId: issues.publicId }).from(issues).where(eq(issues.id, id));
  return row?.publicId ?? null;
}

export function findEvidence(db: D1Database, issueId: string) {
  return drizzle(db)
    .select({
      storageKey: evidenceMedia.storageKey, phase: evidenceMedia.phase, mediaType: evidenceMedia.mediaType,
      width: evidenceMedia.width, height: evidenceMedia.height, createdAt: evidenceMedia.createdAt,
    })
    .from(evidenceMedia)
    .where(eq(evidenceMedia.issueId, issueId))
    .orderBy(asc(evidenceMedia.createdAt), sql`rowid`);
}

/** Public columns only: no author ids, no voter HMACs. */
export function findReports(db: D1Database, issueId: string) {
  return drizzle(db)
    .select({ kind: issueReports.kind, authorLabel: issueReports.authorLabel, body: issueReports.body, severityVote: issueReports.severityVote, createdAt: issueReports.createdAt })
    .from(issueReports)
    .where(eq(issueReports.issueId, issueId))
    .orderBy(asc(issueReports.createdAt), sql`rowid`);
}

/** Rows written in one batch share a millisecond; rowid keeps their insert order. */
export function findHistory(db: D1Database, issueId: string) {
  return drizzle(db)
    .select({
      eventType: statusHistory.eventType, fromStatus: statusHistory.fromStatus, toStatus: statusHistory.toStatus, note: statusHistory.note,
      actorLabel: statusHistory.actorLabel, actorRole: statusHistory.actorRole, createdAt: statusHistory.createdAt,
    })
    .from(statusHistory)
    .where(eq(statusHistory.issueId, issueId))
    .orderBy(asc(statusHistory.createdAt), sql`rowid`);
}

export function findMergedSourceIds(db: D1Database, issueId: string) {
  return drizzle(db).select({ id: issues.id }).from(issues).where(eq(issues.mergedIntoIssueId, issueId));
}

/** By any of the caller's voter pseudonyms (one per merged-in issue), or by name. */
export async function findCorroboration(db: D1Database, issueId: string, userId: string, voterHmacs: string[]) {
  const rows = await drizzle(db).select({ id: issueReports.id }).from(issueReports)
    .where(and(
      eq(issueReports.issueId, issueId),
      inArray(issueReports.kind, ['initial_report', 'observation']),
      or(inArray(issueReports.reporterHmac, voterHmacs), eq(issueReports.authorUserId, userId)),
    )).limit(1);
  return rows.length > 0;
}

export async function hasFlagged(db: D1Database, issueId: string, flagHmac: string) {
  const rows = await drizzle(db).select({ id: issueFlags.id }).from(issueFlags)
    .where(and(eq(issueFlags.issueId, issueId), eq(issueFlags.reporterHmac, flagHmac))).limit(1);
  return rows.length > 0;
}

export async function hasVoted(db: D1Database, issueId: string, cycle: number, userId: string) {
  const rows = await drizzle(db).select({ id: verifications.id }).from(verifications)
    .where(and(eq(verifications.issueId, issueId), eq(verifications.resolutionCycle, cycle), eq(verifications.userId, userId))).limit(1);
  return rows.length > 0;
}
