// FR-12/FR-24/FR-26: the SLA schedule, progress and priority maths. Pure, shared by API, cron and web.
import type { Category, IssueStatus, Severity } from './constants';

const HOUR_MS = 3600_000;
export const DAY_MS = 24 * HOUR_MS;

export const SLA = {
  /** Share of the SLA window after which an open issue reads "Due soon". */
  dueSoonAt: 0.75,
  /** FR-24: elapsed share of the window at which each tier is escalated to. */
  escalateAt: { 2: 1, 3: 1.5 },
  /** FR-24 edge case: total WAITING_PARTS extension per issue. */
  pauseCapDays: 14,
} as const;

const SLOW_CIVIL: readonly Category[] = ['ROAD_PATHWAY', 'TREE_GROUNDS'];

/** Proposed defaults (SRS 9.3, awaiting admin sign-off). */
export function slaHours(category: Category, severity: Severity): { ack: number; resolve: number } {
  if (severity === 'high' || category === 'SAFETY_HAZARD') return { ack: 2, resolve: 24 };
  if (severity === 'medium') return { ack: 6, resolve: 48 };
  return { ack: 24, resolve: (SLOW_CIVIL.includes(category) ? 14 : 7) * 24 };
}

export const slaWindow = (category: Category, severity: Severity, startMs: number) => ({
  startedAt: startMs,
  dueAt: startMs + slaHours(category, severity).resolve * HOUR_MS,
});

export type SlaState = 'ON_TRACK' | 'DUE_SOON' | 'OVERDUE';
export type SlaProgress = {
  state: SlaState;
  elapsedHours: number;
  /** Negative once overdue. */
  remainingHours: number;
  dueAt: number;
  pausedUntil: number | null;
  /** Resolved or archived: the figures are frozen at that moment. */
  closed: boolean;
  escalationTier: number;
};

export type SlaInput = {
  status: IssueStatus;
  slaStartedAt: number | null;
  slaDueAt: number | null;
  slaPausedUntil: number | null;
  createdAt: number;
  resolvedAt: number | null;
  updatedAt: number;
  escalationTier: number;
};

export const isClosed = (status: IssueStatus) => status === 'Resolved' || status === 'Archived';

export function slaProgress(issue: SlaInput, now: number): SlaProgress | null {
  if (issue.slaDueAt === null) return null;
  const closed = isClosed(issue.status);
  const pausedUntil = !closed && issue.slaPausedUntil !== null && issue.slaPausedUntil > now ? issue.slaPausedUntil : null;
  // A pause shifts start and due forward by its length, so the clock reads as stopped until it ends.
  const at = closed ? (issue.resolvedAt ?? issue.updatedAt) : (pausedUntil ?? now);
  const startedAt = issue.slaStartedAt ?? issue.createdAt;
  const window = Math.max(issue.slaDueAt - startedAt, 1);
  const elapsed = Math.max(at - startedAt, 0);
  const state: SlaState = at >= issue.slaDueAt ? 'OVERDUE' : elapsed / window >= SLA.dueSoonAt ? 'DUE_SOON' : 'ON_TRACK';
  return {
    state,
    elapsedHours: Math.floor(elapsed / HOUR_MS),
    remainingHours: Math.trunc((issue.slaDueAt - at) / HOUR_MS),
    dueAt: issue.slaDueAt,
    pausedUntil,
    closed,
    escalationTier: issue.escalationTier,
  };
}

export const SEVERITY_WEIGHT: Record<Severity, number> = { low: 10, medium: 20, high: 40 };

/** FR-26: severity_weight + log2(observation_count) + sla_overdue_hours. Paused and closed issues are not overdue. */
export function priorityScore(severity: Severity, observationCount: number, sla: SlaProgress | null): number {
  const overdue = sla && !sla.closed && !sla.pausedUntil ? Math.max(-sla.remainingHours, 0) : 0;
  return Math.round((SEVERITY_WEIGHT[severity] + Math.log2(Math.max(observationCount, 1)) + overdue) * 10) / 10;
}
