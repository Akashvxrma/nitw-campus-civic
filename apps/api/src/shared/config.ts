import type { D1Database, R2Bucket } from '@cloudflare/workers-types';
import { z } from 'zod';

const originSchema = z.url().refine((v) => URL.canParse(v) && new URL(v).origin === v, 'Must be a bare origin');
const flag = z
  .enum(['true', 'false'])
  .default('false')
  .transform((v) => v === 'true');

/** 32 random bytes, base64: `openssl rand -base64 32`. */
const keySchema = z.string().refine((v) => {
  try {
    return atob(v).length === 32;
  } catch {
    return false;
  }
}, 'Must be 32 bytes, base64');

/** An unfilled `KEY=` line means unset, not a broken deployment. */
const optional = <S extends z.ZodType>(schema: S) => z.preprocess((v) => (v === '' ? undefined : v), schema.optional());

const envSchema = z
  .object({
    DB: z.custom<D1Database>((v) => typeof v === 'object' && v !== null && 'prepare' in v, 'Missing D1 binding'),
    MEDIA_BUCKET: z.custom<R2Bucket>((v) => typeof v === 'object' && v !== null && 'put' in v && 'head' in v, 'Missing R2 binding'),
    ENVIRONMENT: z.enum(['development', 'staging', 'production']),
    ALLOWED_ORIGINS: z
      .string()
      .transform((v) => v.split(',').map((s) => s.trim()))
      .pipe(z.array(originSchema).min(1)),
    // SRS 9.3: false means campus reads need a signed-in user, so it fails closed.
    PUBLIC_READ_ENABLED: flag,
    GOOGLE_CLIENT_ID: z.string().min(1),
    JWT_SECRET: z.string().min(32),
    ESCROW_ENCRYPTION_KEY: keySchema,
    TURNSTILE_SECRET_KEY: z.string().min(1),
    DEV_AUTH_BYPASS: flag,
    // FR-17/FR-18. Resolution rules live in shared/ai/provider.ts.
    AI_PROVIDER: optional(z.enum(['gemini', 'stub'])),
    GEMINI_API_KEY: optional(z.string().min(1)),
    GEMINI_MODEL: optional(z.string().regex(/^[a-z0-9.-]+$/)),
  })
  .refine((env) => !env.DEV_AUTH_BYPASS || env.ENVIRONMENT === 'development', {
    path: ['DEV_AUTH_BYPASS'],
    message: 'Only allowed in development',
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

/** Dev bypass is double-gated: config already rejects it outside development. */
export const devBypass = (config: Config) => config.ENVIRONMENT === 'development' && config.DEV_AUTH_BYPASS;
