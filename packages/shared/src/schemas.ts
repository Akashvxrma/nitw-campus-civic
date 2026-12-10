import { z } from 'zod';
import { CATEGORIES, ISSUE_STATUSES, SEVERITIES, USER_ROLES, ZONE_CODES } from './constants';
import { PUBLIC_ID_PATTERN } from './public-id';

export const categorySchema = z.enum(CATEGORIES);
export const issueStatusSchema = z.enum(ISSUE_STATUSES);
export const zoneCodeSchema = z.enum(ZONE_CODES);
export const userRoleSchema = z.enum(USER_ROLES);
export const severitySchema = z.enum(SEVERITIES);
export const publicIdSchema = z.string().regex(PUBLIC_ID_PATTERN, 'Invalid issue ID');

export const healthResponseSchema = z.object({ status: z.literal('ok') });
export const readyResponseSchema = z.object({ status: z.literal('ready') });
export const errorResponseSchema = z.object({
  error: z.object({
    code: z.string(),
    message: z.string(),
    request_id: z.string(),
    details: z.unknown().optional(),
  }),
});

export type HealthResponse = z.infer<typeof healthResponseSchema>;
export type ReadyResponse = z.infer<typeof readyResponseSchema>;
export type ErrorResponse = z.infer<typeof errorResponseSchema>;
