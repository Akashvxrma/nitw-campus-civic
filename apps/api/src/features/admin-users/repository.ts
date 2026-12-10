// Role and scope writes, and the search behind the /admin users panel.
import type { D1Database, D1PreparedStatement } from '@cloudflare/workers-types';
import type { RoleAssignment, UserRole } from '@nitw/shared';

export type UserRow = {
  id: string; display_name: string; email_domain: string; role: UserRole;
  assigned_zone_ids: string | null; assigned_categories: string | null; is_suspended_until: number | null;
};

const COLUMNS = 'id, display_name, email_domain, role, assigned_zone_ids, assigned_categories, is_suspended_until';
const LIMIT = 20;

/** An exact keyed-hash match, or display names containing the text (LIKE wildcards escaped). */
export async function searchUsers(db: D1Database, query: { emailHash: string } | { name: string }): Promise<UserRow[]> {
  const stmt =
    'emailHash' in query
      ? db.prepare(`SELECT ${COLUMNS} FROM users WHERE email_hash = ?`).bind(query.emailHash)
      : db
          .prepare(`SELECT ${COLUMNS} FROM users WHERE display_name LIKE ? ESCAPE '\\' ORDER BY display_name, id LIMIT ?`)
          .bind(`%${query.name.replace(/[\\%_]/g, (c) => `\\${c}`)}%`, LIMIT);
  return (await stmt.all<UserRow>()).results;
}

export const findUser = (db: D1Database, id: string) => db.prepare(`SELECT ${COLUMNS} FROM users WHERE id = ?`).bind(id).first<UserRow>();

export type Grant = RoleAssignment & { id: string; actorUserId: string | null; now: number };

/** The audit row and the change land together. `target` selects the user (by id or by keyed email hash). */
export function grantStatements(db: D1Database, target: { id: string } | { emailHash: string }, grant: Grant): D1PreparedStatement[] {
  const [where, key] = 'id' in target ? ['id = ?', target.id] : ['email_hash = ?', target.emailHash];
  const zones = JSON.stringify(grant.assignedZoneIds);
  const categories = JSON.stringify(grant.assignedCategories);
  return [
    db
      .prepare(
        `INSERT INTO role_grants (id, user_id, actor_user_id, from_role, to_role, assigned_zone_ids, assigned_categories, note, created_at)
         SELECT ?, id, ?, role, ?, ?, ?, ?, ? FROM users WHERE ${where}`,
      )
      .bind(grant.id, grant.actorUserId, grant.role, zones, categories, grant.note || null, grant.now, key),
    db
      .prepare(`UPDATE users SET role = ?, assigned_zone_ids = ?, assigned_categories = ? WHERE ${where}`)
      .bind(grant.role, zones, categories, key),
  ];
}
