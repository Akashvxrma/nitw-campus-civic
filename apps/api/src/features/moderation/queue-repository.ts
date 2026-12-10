// Reads for the /admin queue. Flags carry no user id, so none can be returned.
import type { D1Database } from '@cloudflare/workers-types';
import { and, desc, eq, inArray, isNull, ne, or, sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/d1';
import { emergencyOverrides, evidenceMedia, issueFlags, issues, users } from '../../shared/db/schema';

const openFlags = sql<number>`(SELECT count(*) FROM issue_flags f WHERE f.issue_id = issues.id AND f.reviewed_at IS NULL)`;

/** Hidden (3+) items first, then by how many people flagged them. */
export function findQueue(db: D1Database, limit: number) {
  return drizzle(db)
    .select({
      id: issues.id, publicId: issues.publicId, title: issues.title, description: issues.description, category: issues.category,
      status: issues.status, zoneCode: issues.zoneCode, moderationState: issues.moderationState, isPseudonymous: issues.isPseudonymous,
      flagCount: openFlags,
    })
    .from(issues)
    .where(and(ne(issues.moderationState, 'rejected'), isNull(issues.mergedIntoIssueId), or(eq(issues.moderationState, 'flagged'), sql`${openFlags} > 0`)))
    .orderBy(sql`issues.moderation_state = 'flagged' DESC`, desc(openFlags), desc(issues.updatedAt))
    .limit(limit);
}

export function findOpenFlags(db: D1Database, issueIds: string[]) {
  return drizzle(db)
    .select({ issueId: issueFlags.issueId, reason: issueFlags.reason, note: issueFlags.note })
    .from(issueFlags)
    .where(and(inArray(issueFlags.issueId, issueIds), isNull(issueFlags.reviewedAt)));
}

export function findEvidenceFor(db: D1Database, issueIds: string[]) {
  return drizzle(db)
    .select({ issueId: evidenceMedia.issueId, storageKey: evidenceMedia.storageKey, mediaType: evidenceMedia.mediaType, phase: evidenceMedia.phase })
    .from(evidenceMedia)
    .where(inArray(evidenceMedia.issueId, issueIds));
}

export function findPendingOverrides(db: D1Database) {
  return drizzle(db)
    .select({
      publicId: issues.publicId, title: issues.title, status: issues.status, category: issues.category, note: emergencyOverrides.note,
      requestedById: emergencyOverrides.requestedBy, requestedBy: users.displayName, requestedAt: emergencyOverrides.requestedAt,
    })
    .from(emergencyOverrides)
    .innerJoin(issues, and(eq(emergencyOverrides.issueId, issues.id), eq(emergencyOverrides.resolutionCycle, issues.resolutionCycle)))
    .innerJoin(users, eq(emergencyOverrides.requestedBy, users.id))
    .where(and(isNull(emergencyOverrides.approvedBy), sql`${issues.status} NOT IN ('Resolved', 'Archived')`))
    .orderBy(emergencyOverrides.requestedAt)
    .limit(50);
}

export async function findRole(db: D1Database, userId: string) {
  const [row] = await drizzle(db).select({ role: users.role }).from(users).where(eq(users.id, userId));
  return row?.role;
}

export async function findState(db: D1Database, issueId: string) {
  const [row] = await drizzle(db).select({ state: issues.moderationState }).from(issues).where(eq(issues.id, issueId));
  return row?.state ?? 'published';
}
