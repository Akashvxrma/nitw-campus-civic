import type { D1Database } from '@cloudflare/workers-types';
import { and, asc, eq } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/d1';
import { contactReports, escalationContacts } from '../../shared/db/schema';

export function listContacts(db: D1Database) {
  return drizzle(db)
    .select()
    .from(escalationContacts)
    .where(eq(escalationContacts.active, true))
    .orderBy(asc(escalationContacts.officeName), asc(escalationContacts.tier));
}

export async function contactExists(db: D1Database, id: string) {
  const rows = await drizzle(db).select({ id: escalationContacts.id }).from(escalationContacts)
    .where(and(eq(escalationContacts.id, id), eq(escalationContacts.active, true))).limit(1);
  return rows.length > 0;
}

export const insertContactReport = (db: D1Database, row: typeof contactReports.$inferInsert) => drizzle(db).insert(contactReports).values(row);
