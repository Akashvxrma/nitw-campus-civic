import type { D1Database } from '@cloudflare/workers-types';
import { RateLimitError } from '@nitw/shared';
import type { Context } from 'hono';
import { createMiddleware } from 'hono/factory';
import { sha256Hex } from './escrow';
import type { AppEnv } from './types';

export type Limit = { limit: number; windowS: number };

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

/** The subject (an IP or user id) is hashed before it is stored. */
export const rateLimit = (scope: string, rule: Limit, subject: (c: Context<AppEnv>) => string) =>
  createMiddleware<AppEnv>(async (c, next) => {
    await consume(c.get('config').DB, `${scope}:${await sha256Hex(subject(c))}`, rule);
    await next();
  });
