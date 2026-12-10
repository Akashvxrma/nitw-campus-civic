import type { D1Database } from '@cloudflare/workers-types';
import { and, eq } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/d1';
import { evidenceMedia, issues } from '../../shared/db/schema';

/** FR-27: true when the evidence belongs to a report a moderator rejected. */
export async function isTakenDown(db: D1Database, storageKey: string) {
  const rows = await drizzle(db)
    .select({ id: evidenceMedia.id })
    .from(evidenceMedia)
    .innerJoin(issues, eq(evidenceMedia.issueId, issues.id))
    .where(and(eq(evidenceMedia.storageKey, storageKey), eq(issues.moderationState, 'rejected')))
    .limit(1);
  return rows.length > 0;
}
