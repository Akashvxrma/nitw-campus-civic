import type { D1Database } from '@cloudflare/workers-types';
import type { NotificationType } from '@nitw/shared';

export type PendingRow = {
  id: string; user_id: string; issue_id: string | null; type: NotificationType; title: string; body: string; observation_count: number | null;
};

const CLAIM_MAX = 500;

/** UPDATE ... RETURNING is the claim: a row can only go from NULL to dispatched once. */
export async function claimPending(db: D1Database, frequency: string, now: number): Promise<PendingRow[]> {
  const { results } = await db
    .prepare(
      `UPDATE notifications SET dispatched_at = ?1 WHERE id IN (
         SELECT n.id FROM notifications n JOIN users u ON u.id = n.user_id
         WHERE n.dispatched_at IS NULL AND u.notification_frequency = ?2 ORDER BY n.created_at LIMIT ${CLAIM_MAX}
       ) AND dispatched_at IS NULL
       RETURNING id, user_id, issue_id, type, title, body,
         (SELECT observation_count FROM issues WHERE issues.id = notifications.issue_id) AS observation_count`,
    )
    .bind(now, frequency)
    .all<PendingRow>();
  return results;
}

/** D1 caps bound parameters, so ids go through json_each as one value. */
export async function release(db: D1Database, ids: string[]) {
  await db.prepare('UPDATE notifications SET dispatched_at = NULL WHERE id IN (SELECT value FROM json_each(?))').bind(JSON.stringify(ids)).run();
}
