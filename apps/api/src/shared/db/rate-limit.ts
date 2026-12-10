import { index, integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';

/** One row per accepted request, so windows slide. Keys are hashes or pseudonyms, never user ids. */
export const rateLimitHits = sqliteTable(
  'rate_limit_hits',
  { key: text('key').notNull(), at: integer('at').notNull() },
  (t) => [index('rate_limit_hits_key_at_idx').on(t.key, t.at)],
);
