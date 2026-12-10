import type { D1Database } from '@cloudflare/workers-types';
import type { NotificationFrequency } from '@nitw/shared';
import { and, count, desc, eq, inArray, isNull, sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/d1';
import { issueReports, issues, notifications, users } from '../../shared/db/schema';

export function listNotifications(db: D1Database, userId: string, limit: number) {
  return drizzle(db)
    .select({
      id: notifications.id, type: notifications.type, title: notifications.title, body: notifications.body,
      publicId: issues.publicId, readAt: notifications.readAt, createdAt: notifications.createdAt,
    })
    .from(notifications)
    .leftJoin(issues, eq(notifications.issueId, issues.id))
    .where(eq(notifications.userId, userId))
    .orderBy(desc(notifications.createdAt), desc(sql`notifications.rowid`))
    .limit(limit);
}

export async function countUnread(db: D1Database, userId: string) {
  const [row] = await drizzle(db).select({ value: count() }).from(notifications).where(and(eq(notifications.userId, userId), isNull(notifications.readAt)));
  return row?.value ?? 0;
}

/** Scoped by owner, so one user can never touch another's row. False means "not yours or not there". */
export async function markRead(db: D1Database, userId: string, id: string) {
  const rows = await drizzle(db)
    .update(notifications)
    .set({ readAt: sql`COALESCE(${notifications.readAt}, ${Date.now()})` })
    .where(and(eq(notifications.id, id), eq(notifications.userId, userId)))
    .returning({ id: notifications.id });
  return rows.length === 1;
}

export async function getFrequency(db: D1Database, userId: string) {
  const [row] = await drizzle(db).select({ value: users.notificationFrequency }).from(users).where(eq(users.id, userId));
  return row?.value;
}

/** Choosing In-App Only also cancels anything still owed by email or push. */
export async function setFrequency(db: D1Database, userId: string, frequency: NotificationFrequency) {
  const d = drizzle(db);
  await d.batch([
    d.update(users).set({ notificationFrequency: frequency }).where(eq(users.id, userId)),
    ...(frequency === 'IN_APP_ONLY'
      ? [d.update(notifications).set({ dispatchedAt: new Date() }).where(and(eq(notifications.userId, userId), isNull(notifications.dispatchedAt)))]
      : []),
  ]);
}

/** Named filings only: a pseudonymous issue has no creator_user_id, so it can never appear here. */
export function findReported(db: D1Database, userId: string, limit: number) {
  return drizzle(db).select().from(issues).where(eq(issues.creatorUserId, userId)).orderBy(desc(issues.updatedAt)).limit(limit);
}

export function findWatching(db: D1Database, userId: string, limit: number) {
  const d = drizzle(db);
  const observed = d
    .select({ id: issueReports.issueId })
    .from(issueReports)
    .where(and(eq(issueReports.authorUserId, userId), eq(issueReports.kind, 'observation')));
  return d.select().from(issues).where(inArray(issues.id, observed)).orderBy(desc(issues.updatedAt)).limit(limit);
}
