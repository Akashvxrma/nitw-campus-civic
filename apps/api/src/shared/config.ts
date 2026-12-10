import type { D1Database } from '@cloudflare/workers-types';
import { z } from 'zod';

const originSchema = z.url().refine((v) => URL.canParse(v) && new URL(v).origin === v, 'Must be a bare origin');

const envSchema = z.object({
  DB: z.custom<D1Database>((v) => typeof v === 'object' && v !== null && 'prepare' in v, 'Missing D1 binding'),
  ENVIRONMENT: z.enum(['development', 'staging', 'production']),
  ALLOWED_ORIGINS: z
    .string()
    .transform((v) => v.split(',').map((s) => s.trim()))
    .pipe(z.array(originSchema).min(1)),
  // SRS 9.3: false means campus reads need a signed-in user (Part 2), so it fails closed.
  PUBLIC_READ_ENABLED: z
    .enum(['true', 'false'])
    .default('false')
    .transform((v) => v === 'true'),
});

export type Bindings = z.input<typeof envSchema>;
export type Config = z.output<typeof envSchema>;

/** Throws on any missing or malformed binding. The message names keys, never values. */
export function loadConfig(env: unknown): Config {
  const result = envSchema.safeParse(env);
  if (result.success) return result.data;
  const keys = [...new Set(result.error.issues.map((i) => String(i.path[0] ?? 'env')))];
  throw new Error(`Invalid environment: ${keys.join(', ')}`);
}
