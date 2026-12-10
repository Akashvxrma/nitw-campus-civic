import { z } from 'zod';
import { USER_ROLES } from './constants';

export const ALLOWED_EMAIL_DOMAINS = ['student.nitw.ac.in', 'nitw.ac.in'] as const;
export const ANONYMOUS_AUTHOR = 'Anonymous Campus Member';

export const googleLoginSchema = z.strictObject({
  idToken: z.string().min(1).max(4096),
  turnstileToken: z.string().max(2048).optional(),
});

export const devLoginSchema = z.strictObject({ role: z.enum(USER_ROLES) });

/** Claims carried by the access token; the minimum RBAC needs. */
export const authUserSchema = z.object({
  id: z.string(),
  role: z.enum(USER_ROLES),
  assignedZoneIds: z.array(z.string()),
  assignedCategories: z.array(z.string()),
});

export type AuthUser = z.infer<typeof authUserSchema>;
export type SessionUser = AuthUser & { displayName: string };
export type SessionResponse = { accessToken: string; user: SessionUser };
