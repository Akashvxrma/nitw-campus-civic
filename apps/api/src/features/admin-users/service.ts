// MODERATOR_ADMIN assigns roles and resolver scopes. Takes effect at the member's next token refresh (<= 15 min).
import { ConflictError, NotFoundError, type AdminUser, type AuthUser, type RoleAssignment } from '@nitw/shared';
import type { Config } from '../../shared/config';
import { emailHash } from '../../shared/escrow';
import { logger } from '../../shared/logger';
import * as repo from './repository';

const list = (json: string | null): string[] => (json ? (JSON.parse(json) as string[]) : []);

export const toAdminUser = (r: repo.UserRow, now = Date.now()): AdminUser => ({
  id: r.id,
  displayName: r.display_name,
  emailDomain: r.email_domain,
  role: r.role,
  assignedZoneIds: list(r.assigned_zone_ids),
  assignedCategories: list(r.assigned_categories),
  suspended: (r.is_suspended_until ?? 0) > now,
});

/** Addresses are never stored, so a full address is looked up by its keyed hash and never echoed back. */
export async function searchUsers(config: Config, q: string) {
  const query = q.includes('@') ? { emailHash: await emailHash(q, config.ESCROW_ENCRYPTION_KEY) } : { name: q };
  return { users: (await repo.searchUsers(config.DB, query)).map((r) => toAdminUser(r)) };
}

export async function assignRole(config: Config, actor: AuthUser, userId: string, input: RoleAssignment) {
  // An admin cannot lock themselves out; another admin has to demote them.
  if (userId === actor.id && input.role !== 'MODERATOR_ADMIN') throw new ConflictError('You cannot remove your own admin role');
  if (!(await repo.findUser(config.DB, userId))) throw new NotFoundError('User not found');
  await config.DB.batch(repo.grantStatements(config.DB, { id: userId }, { ...input, id: crypto.randomUUID(), actorUserId: actor.id, now: Date.now() }));
  const updated = await repo.findUser(config.DB, userId);
  if (!updated) throw new NotFoundError('User not found');
  logger.info('role assigned', { role: input.role, zones: input.assignedZoneIds.length, categories: input.assignedCategories.length });
  return { user: toAdminUser(updated) };
}
