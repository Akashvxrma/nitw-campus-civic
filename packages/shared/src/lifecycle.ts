// FR-11 to FR-16 rules shared by the API (enforcement) and the web app (what to offer).
import type { Category, IssueStatus, SnapType } from './constants';

/** FR-14: allowed moves. Archived is terminal; Open -> Resolved also needs an instant-fix note (API). */
export const TRANSITIONS: Record<IssueStatus, readonly IssueStatus[]> = {
  Open: ['Acknowledged', 'Under review', 'In progress', 'Resolved', 'Archived'],
  Acknowledged: ['Under review', 'In progress', 'Resolved', 'Archived'],
  'Under review': ['Acknowledged', 'In progress', 'Resolved', 'Archived'],
  'In progress': ['Under review', 'Resolved', 'Archived'],
  Resolved: ['Reopened', 'Archived'],
  Reopened: ['Acknowledged', 'Under review', 'In progress', 'Resolved', 'Archived'],
  Archived: [],
};

export const canTransition = (from: IssueStatus, to: IssueStatus) => TRANSITIONS[from].includes(to);

export const ARCHIVE_REASONS = ['DUPLICATE', 'SPAM', 'INVALID_LOCATION', 'OBSOLETE'] as const;
export type ArchiveReason = (typeof ARCHIVE_REASONS)[number];

/** FR-15: faults a photo cannot show; a structured resolution note may stand in for the AFTER photo. */
export const NOTE_PROOF_CATEGORIES: readonly Category[] = ['WIFI_NETWORK', 'WATER_SUPPLY', 'MESS_HYGIENE'];
export const RESOLUTION_NOTE_MIN = 10;

/** FR-11: categories that describe the same physical fault and dedupe together. */
const LINKED_GROUPS: readonly (readonly Category[])[] = [['WATER_SUPPLY', 'DRAINAGE_WATERLOGGING']];
export const relatedCategories = (category: Category): Category[] => [
  ...new Set([category, ...LINKED_GROUPS.filter((g) => g.includes(category)).flat()]),
];

export const INDOOR_SNAPS: readonly SnapType[] = ['INSIDE_BUILDING', 'NEAR_BUILDING'];
export const isIndoor = (snap: SnapType | null | undefined) => !!snap && INDOOR_SNAPS.includes(snap);

export const DEDUPE = { radiusM: 25, resolvedWindowDays: 30, max: 3 } as const;
export const VERIFY = {
  verifiedAt: 2,
  disputedAt: 2,
  disputeWindowDays: 7,
  creatorAfterHours: 48,
  chronicAt: 3,
  reopenSlaHours: 24,
} as const;
/** NFR-04: corroborations per user per hour. */
export const OBSERVE_LIMIT = { limit: 30, windowS: 3600 } as const;

/** The 3-stage citizen progress bar. Archived sits outside it. */
export type ProgressStage = 'reported' | 'in_progress' | 'resolved' | 'archived';
export function progressStage(status: IssueStatus): ProgressStage {
  if (status === 'Archived') return 'archived';
  if (status === 'Resolved') return 'resolved';
  if (status === 'Open' || status === 'Reopened') return 'reported';
  return 'in_progress';
}
