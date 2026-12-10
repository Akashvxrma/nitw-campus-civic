import type { D1Database } from '@cloudflare/workers-types';
import type { UserRole } from '@nitw/shared';
import { and, eq, gt, isNull } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/d1';
import { authSessions, users } from '../../shared/db/schema';

export type NewUser = typeof users.$inferInsert & { role: UserRole };
type UserRow = typeof users.$inferSelect;

/** Insert on first sign-in. Existing users keep their admin-assigned role and scope. */
export async function upsertUser(db: D1Database, user: NewUser, overwriteRole = false): Promise<UserRow> {
  const set = overwriteRole
    ? { displayName: user.displayName, role: user.role, assignedZoneIds: user.assignedZoneIds, assignedCategories: user.assignedCategories }
    : { displayName: user.displayName };
  const [row] = await drizzle(db).insert(users).values(user).onConflictDoUpdate({ target: users.emailHash, set }).returning();
  if (!row) throw new Error('User upsert returned no row');
  return row;
}

export async function findUser(db: D1Database, id: string): Promise<UserRow | undefined> {
  return drizzle(db).select().from(users).where(eq(users.id, id)).get();
}

export async function createSession(db: D1Database, session: typeof authSessions.$inferInsert) {
  await drizzle(db).insert(authSessions).values(session);
}

export async function findSession(db: D1Database, id: string) {
  return drizzle(db).select().from(authSessions).where(eq(authSessions.id, id)).get();
}

/** Compare-and-swap: only the current, live hash can be rotated, so two racing refreshes cannot both win. */
export async function rotateSession(db: D1Database, id: string, oldHash: string, newHash: string): Promise<boolean> {
  const rows = await drizzle(db)
    .update(authSessions)
    .set({ refreshTokenHash: newHash })
    .where(
      and(
        eq(authSessions.id, id),
        eq(authSessions.refreshTokenHash, oldHash),
        isNull(authSessions.revokedAt),
        gt(authSessions.expiresAt, new Date()),
      ),
    )
    .returning({ id: authSessions.id });
  return rows.length === 1;
}

export async function revokeSession(db: D1Database, id: string) {
  await drizzle(db)
    .update(authSessions)
    .set({ revokedAt: new Date() })
    .where(and(eq(authSessions.id, id), isNull(authSessions.revokedAt)));
}
