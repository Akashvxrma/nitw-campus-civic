import type { UserRole } from '@nitw/shared';

const LABELS: Record<UserRole, string> = {
  STUDENT: 'Student',
  FACULTY_STAFF: 'Faculty / Staff',
  RESOLVER: 'Resolver',
  MODERATOR_ADMIN: 'Admin',
};

export const roleLabel = (role: UserRole) => LABELS[role];

/** Only same-app paths: blocks open redirects such as `//evil.example` or `https://…`. */
export const safeRedirect = (value: unknown): string | undefined =>
  typeof value === 'string' && value.startsWith('/') && !value.startsWith('//') && !value.startsWith('/\\') ? value : undefined;
