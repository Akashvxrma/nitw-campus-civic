import type { D1Database } from '@cloudflare/workers-types';
import { RateLimitError } from '@nitw/shared';
import type { Context } from 'hono';
import { createMiddleware } from 'hono/factory';
import { scopedPseudonym } from './escrow';
import type { AppEnv } from './types';

export type Limit = { limit: number; windowS: number };

/** No rule may use a longer window: the daily purge drops every hit older than this. */
export const MAX_WINDOW_S = 24 * 3600;

/** Records one hit, or throws 429. The count and insert are one statement, so concurrent calls cannot overshoot. */
export async function consume(db: D1Database, key: string, { limit, windowS }: Limit, now = Date.now()): Promise<void> {
  const since = now - windowS * 1000;
  const [, inserted] = await db.batch([
    db.prepare('DELETE FROM rate_limit_hits WHERE key = ?1 AND at <= ?2').bind(key, since),
    db
      .prepare('INSERT INTO rate_limit_hits (key, at) SELECT ?1, ?2 WHERE (SELECT count(*) FROM rate_limit_hits WHERE key = ?1 AND at > ?3) < ?4')
      .bind(key, now, since, limit),
  ]);
  if (!inserted?.meta.changes) throw new RateLimitError('Too many requests. Try again later.', { retryAfterS: windowS });
}

/** `consume` clears only the key it is given, so keys that never come back need this. */
export async function purgeExpiredHits(db: D1Database, now = Date.now()): Promise<number> {
  const { meta } = await db.prepare('DELETE FROM rate_limit_hits WHERE at <= ?').bind(now - MAX_WINDOW_S * 1000).run();
  return meta.changes;
}

/** The subject (an IP or user id) is stored as a keyed pseudonym, per scope: plain hashes of IPv4 addresses can be enumerated. */
export const rateLimit = (scope: string, rule: Limit, subject: (c: Context<AppEnv>) => string) =>
  createMiddleware<AppEnv>(async (c, next) => {
    const { DB, ESCROW_ENCRYPTION_KEY } = c.get('config');
    await consume(DB, `${scope}:${await scopedPseudonym('quota', `${scope}:${subject(c)}`, ESCROW_ENCRYPTION_KEY)}`, rule);
    await next();
  });
