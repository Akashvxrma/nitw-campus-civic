// Pure part of `pnpm admin:grant-role`: argument checks and the statements, shared by the local and remote paths.
import type { D1Database, D1PreparedStatement } from '@cloudflare/workers-types';
import { ALLOWED_EMAIL_DOMAINS, roleAssignmentSchema } from '@nitw/shared';
import { z } from 'zod';
import { grantStatements } from '../src/features/admin-users/repository';

const list = z
  .string()
  .optional()
  .transform((v) => (v ? v.split(',').map((s) => s.trim()).filter(Boolean) : []));

export const grantArgsSchema = z
  .object({
    email: z.string().trim().toLowerCase().pipe(z.email()),
    role: z.string(),
    zones: list,
    categories: list,
    note: z.string().default('grant-role bootstrap'),
    env: z.enum(['staging', 'production']).optional(),
  })
  .refine((a) => (ALLOWED_EMAIL_DOMAINS as readonly string[]).includes(a.email.split('@')[1] ?? ''), { path: ['email'], message: 'Not an NITW address' })
  .transform(({ email, env, ...rest }, ctx) => {
    const assignment = roleAssignmentSchema.safeParse({ role: rest.role, assignedZoneIds: rest.zones, assignedCategories: rest.categories, note: rest.note });
    if (!assignment.success) {
      for (const issue of assignment.error.issues) ctx.addIssue({ code: 'custom', path: issue.path, message: issue.message });
      return z.NEVER;
    }
    return { email, env, domain: email.split('@')[1] as (typeof ALLOWED_EMAIL_DOMAINS)[number], assignment: assignment.data };
  });
export type GrantArgs = z.output<typeof grantArgsSchema>;

/** `--email a@b --role X --zones A,B` -> { email, role, zones, ... }. */
export function parseFlags(argv: string[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (let i = 0; i < argv.length; i++) {
    const flag = argv[i]!;
    if (!flag.startsWith('--')) throw new Error(`Unexpected argument: ${flag}`);
    const [name, inline] = flag.slice(2).split('=', 2) as [string, string | undefined];
    out[name] = inline ?? argv[++i] ?? '';
  }
  return out;
}

/**
 * Creates the account if the person has never signed in (first sign-in then keeps the granted role, see
 * auth/repository upsertUser), records the grant in role_grants with no actor, and applies it.
 */
export function bootstrapStatements(db: D1Database, args: GrantArgs, hash: string, now: number): D1PreparedStatement[] {
  const defaultRole = args.domain === 'student.nitw.ac.in' ? 'STUDENT' : 'FACULTY_STAFF';
  return [
    db
      .prepare(
        `INSERT INTO users (id, email_domain, email_hash, display_name, role, assigned_zone_ids, assigned_categories, created_at)
         VALUES (?, ?, ?, 'NITW Member', ?, '[]', '[]', ?) ON CONFLICT(email_hash) DO NOTHING`,
      )
      .bind(crypto.randomUUID(), args.domain, hash, defaultRole, now),
    ...grantStatements(db, { emailHash: hash }, { ...args.assignment, id: crypto.randomUUID(), actorUserId: null, now }),
  ];
}
