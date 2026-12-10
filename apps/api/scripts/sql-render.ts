// Turns the D1 calls of the real seed code into one SQL file for `wrangler d1 execute --remote --file`,
// which takes no bound parameters. Reads see an empty database; values are rendered as SQLite literals.
import type { D1Database } from '@cloudflare/workers-types';

type Value = string | number | boolean | null | undefined;

export function sqlLiteral(value: Value): string {
  if (value === null || value === undefined) return 'NULL';
  if (typeof value === 'boolean') return value ? '1' : '0';
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new Error('Non-finite number in seed data');
    return String(value);
  }
  if (typeof value !== 'string') throw new Error(`Unsupported bound value: ${typeof value}`);
  if (value.includes('\0')) throw new Error('NUL byte in seed data');
  return `'${value.replaceAll("'", "''")}'`;
}

/** Splices literals into `?` placeholders. Seed SQL has no `?` inside its own string literals. */
export function inline(sql: string, params: Value[]): string {
  const parts = sql.split('?');
  if (parts.length - 1 !== params.length) throw new Error(`Expected ${parts.length - 1} values, got ${params.length}`);
  return parts.reduce((out, part, i) => out + (i === 0 ? '' : sqlLiteral(params[i - 1])) + part, '').trim();
}

/** A D1 stand-in that records every write. Reads return nothing, so seed code takes its "fresh database" path. */
export function recordingD1() {
  const statements: string[] = [];
  const statement = (sql: string, params: Value[] = []) => {
    const stmt = {
      sql,
      params,
      bind: (...values: Value[]) => statement(sql, values),
      all: async () => ({ results: [], success: true, meta: {} }),
      raw: async () => [],
      first: async () => null,
      run: async () => {
        statements.push(inline(sql, params));
        return { results: [], success: true, meta: { changes: 0 } };
      },
    };
    return stmt;
  };
  const db = {
    prepare: (sql: string) => statement(sql),
    batch: async (batch: ReturnType<typeof statement>[]) => {
      for (const s of batch) statements.push(inline(s.sql, s.params));
      return batch.map(() => ({ results: [], success: true, meta: { changes: 0 } }));
    },
  };
  return { db: db as unknown as D1Database, statements };
}
