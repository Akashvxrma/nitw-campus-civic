// Part 8: role and resolver-scope assignment (/admin users panel and the grant-role bootstrap script).
import { z } from 'zod';
import { CATEGORIES, PUBLIC_ID_ZONE_CODES, USER_ROLES, type UserRole } from './constants';

const unique = <T extends z.ZodType>(item: T) => z.array(item).max(32).transform((v) => [...new Set(v)]);

/** RESOLVER needs at least one zone and one category; every other role carries no scope. */
export const roleAssignmentSchema = z
  .strictObject({
    role: z.enum(USER_ROLES),
    assignedZoneIds: unique(z.enum(PUBLIC_ID_ZONE_CODES)).default([]),
    assignedCategories: unique(z.enum(CATEGORIES)).default([]),
    note: z.string().trim().max(500).default(''),
  })
  .refine((v) => v.role !== 'RESOLVER' || (v.assignedZoneIds.length > 0 && v.assignedCategories.length > 0), {
    path: ['assignedZoneIds'],
    message: 'A resolver needs at least one zone and one category',
  })
  .refine((v) => v.role === 'RESOLVER' || (v.assignedZoneIds.length === 0 && v.assignedCategories.length === 0), {
    path: ['role'],
    message: 'Only resolvers carry a zone or category scope',
  });
export type RoleAssignment = z.output<typeof roleAssignmentSchema>;

/** `?q=`: a full address is matched by its keyed hash only; anything else searches display names. */
export const userSearchSchema = z.strictObject({ q: z.string().trim().min(2).max(120) });
export const userParamSchema = z.strictObject({ id: z.uuid() });

export type AdminUser = {
  id: string;
  displayName: string;
  emailDomain: string;
  role: UserRole;
  assignedZoneIds: string[];
  assignedCategories: string[];
  suspended: boolean;
};
