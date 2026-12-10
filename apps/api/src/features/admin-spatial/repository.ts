import type { D1Database } from '@cloudflare/workers-types';
import { and, count, eq, isNotNull, isNull } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/d1';
import { contactReports, escalationContacts, issues, spatialAssets, spatialOverrides } from '../../shared/db/schema';

export function listAssets(db: D1Database) {
  return drizzle(db)
    .select({ osmAnchor: spatialAssets.osmAnchor, osmName: spatialAssets.osmName, isAbandoned: spatialAssets.isAbandoned, sha: spatialAssets.lastSyncedSha })
    .from(spatialAssets);
}

export function issueCountsByAnchor(db: D1Database) {
  return drizzle(db).select({ osmAnchor: issues.osmAnchor, value: count() }).from(issues).where(isNotNull(issues.osmAnchor)).groupBy(issues.osmAnchor);
}

export const listOverrides = (db: D1Database) =>
  drizzle(db).select({ osmAnchor: spatialOverrides.osmAnchor, name: spatialOverrides.name, aliases: spatialOverrides.aliases }).from(spatialOverrides);

export const listAllContacts = (db: D1Database) => drizzle(db).select().from(escalationContacts).orderBy(escalationContacts.officeName, escalationContacts.tier);

export const listOpenContactReports = (db: D1Database) =>
  drizzle(db).select({ contactId: contactReports.contactId, note: contactReports.note }).from(contactReports).where(isNull(contactReports.resolvedAt));

/** The override row and the catalogue row it shows through change together. Null `row` removes the override. */
export async function writeOverride(
  db: D1Database,
  osmAnchor: string,
  shown: { overrideName: string | null; aliases: string[] },
  row: typeof spatialOverrides.$inferInsert | null,
) {
  const d = drizzle(db);
  await d.batch([
    d.update(spatialAssets).set(shown).where(eq(spatialAssets.osmAnchor, osmAnchor)),
    row
      ? d.insert(spatialOverrides).values(row).onConflictDoUpdate({ target: spatialOverrides.osmAnchor, set: row })
      : d.delete(spatialOverrides).where(eq(spatialOverrides.osmAnchor, osmAnchor)),
  ]);
}

/** False when there is no such contact. A confirmation also closes its open "wrong info" reports. */
export async function updateContact(db: D1Database, id: string, set: Partial<typeof escalationContacts.$inferInsert>) {
  const d = drizzle(db);
  const [rows] = await d.batch([
    d.update(escalationContacts).set(set).where(eq(escalationContacts.id, id)).returning({ id: escalationContacts.id }),
    ...(set.verifiedAt
      ? [d.update(contactReports).set({ resolvedAt: set.verifiedAt }).where(and(eq(contactReports.contactId, id), isNull(contactReports.resolvedAt)))]
      : []),
  ]);
  return rows.length === 1;
}
