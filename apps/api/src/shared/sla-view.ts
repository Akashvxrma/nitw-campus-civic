// Row -> shared SLA maths. Used by issue detail, triage and my-reports.
import { slaProgress } from '@nitw/shared';
import type { issues } from './db/schema';

type Row = Pick<
  typeof issues.$inferSelect,
  'status' | 'slaStartedAt' | 'slaDueAt' | 'slaPausedUntil' | 'createdAt' | 'resolvedAt' | 'updatedAt' | 'escalationTier'
>;

export const slaOf = (issue: Row, now = Date.now()) =>
  slaProgress(
    {
      status: issue.status,
      slaStartedAt: issue.slaStartedAt?.getTime() ?? null,
      slaDueAt: issue.slaDueAt?.getTime() ?? null,
      slaPausedUntil: issue.slaPausedUntil?.getTime() ?? null,
      createdAt: issue.createdAt.getTime(),
      resolvedAt: issue.resolvedAt?.getTime() ?? null,
      updatedAt: issue.updatedAt.getTime(),
      escalationTier: issue.escalationTier,
    },
    now,
  );
