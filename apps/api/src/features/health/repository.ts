import type { D1Database } from '@cloudflare/workers-types';
import { sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/d1';

export async function pingDatabase(db: D1Database): Promise<void> {
  await drizzle(db).run(sql`SELECT 1`);
}
