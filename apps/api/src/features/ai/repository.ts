import type { D1Database } from '@cloudflare/workers-types';
import { and, eq, isNull, sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/d1';
import type { Category, Severity } from '@nitw/shared';
import { aiAnalyses, evidenceMedia } from '../../shared/db/schema';

export async function findEvidenceByKey(db: D1Database, storageKey: string) {
  const [row] = await drizzle(db)
    .select({ id: evidenceMedia.id, issueId: evidenceMedia.issueId, redactedClientSide: evidenceMedia.redactedClientSide })
    .from(evidenceMedia)
    .where(eq(evidenceMedia.storageKey, storageKey));
  return row;
}

export const insertAnalysis = (db: D1Database, row: typeof aiAnalyses.$inferInsert) => drizzle(db).insert(aiAnalyses).values(row);

type Filed = { analysisId: string; ownerTag: string; issueId: string; mediaId: string | null; category: Category; severity: Severity };

/**
 * Ties a draft's suggestion to the filed issue and records whether it was kept. The owner tag is cleared in
 * the same statement, so nothing derived from a person stays next to a (possibly pseudonymous) issue.
 */
export const linkAnalysis = (db: D1Database, { analysisId, ownerTag, issueId, mediaId, category, severity }: Filed) =>
  drizzle(db)
    .update(aiAnalyses)
    .set({
      issueId,
      evidenceMediaId: mediaId,
      ownerTag: null,
      userAccepted: sql`${aiAnalyses.suggestedCategory} = ${category} AND ${aiAnalyses.suggestedSeverity} = ${severity}`,
    })
    .where(and(eq(aiAnalyses.id, analysisId), eq(aiAnalyses.ownerTag, ownerTag), isNull(aiAnalyses.issueId)));
