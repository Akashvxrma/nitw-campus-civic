// Part 6 request bodies and responses: flags, moderation, canonical merge, contacts and spatial overrides.
import { z } from 'zod';
import type { Category, IssueStatus, PublicIdZoneCode } from './constants';
import { OSM_ANCHOR_PATTERN, type EvidenceItem } from './issue-detail-schemas';
import { ARCHIVE_REASONS } from './lifecycle';
import { publicIdSchema } from './schemas';

export const FLAG_REASONS = ['SPAM', 'INAPPROPRIATE', 'PRIVATE_SPACE'] as const;
export type FlagReason = (typeof FLAG_REASONS)[number];
/** FR-27: this many distinct people hide the media until a moderator looks. */
export const FLAG_THRESHOLD = 3;
export const FLAG_LIMIT = { limit: 20, windowS: 3600 } as const;
export const CONTACT_FLAG_LIMIT = { limit: 10, windowS: 3600 } as const;
export const SUSPEND_MAX_DAYS = 30;
export const MODERATION_ACTIONS = ['restore', 'reject', 'suspend'] as const;

const note = z.string().trim().max(500);
const reasonNote = note.min(5, 'Say briefly why');

export const flagSchema = z.strictObject({ reason: z.enum(FLAG_REASONS), note: note.default('') });

export const moderateSchema = z.discriminatedUnion('action', [
  z.strictObject({ action: z.literal('restore'), note: note.default('') }),
  z.strictObject({ action: z.literal('reject'), reasonCode: z.enum(ARCHIVE_REASONS), note: note.default('') }),
  z.strictObject({ action: z.literal('suspend'), days: z.number().int().min(1).max(SUSPEND_MAX_DAYS), note: reasonNote }),
]);

export const mergeSchema = z
  .strictObject({
    sourcePublicId: publicIdSchema,
    targetPublicId: publicIdSchema,
    confirmCrossZone: z.boolean().default(false),
    note: note.default(''),
  })
  .refine((v) => v.sourcePublicId !== v.targetPublicId, { message: 'Pick two different issues', path: ['targetPublicId'] });

export const contactParamSchema = z.object({ contactId: z.string().regex(/^[A-Za-z0-9:*_-]{1,80}$/, 'Invalid contact id') });
export const contactFlagSchema = z.strictObject({ note: note.default('') });

const optionalText = (max: number) => z.string().trim().min(1).max(max).nullable().optional();
const hours = z.number().int().min(1).max(24 * 90).optional();

export const contactPatchSchema = z.strictObject({
  roleTitle: z.string().trim().min(2).max(80).optional(),
  officeName: z.string().trim().min(2).max(120).optional(),
  officerName: optionalText(80),
  email: z.email().max(120).nullable().optional(),
  phone: z.string().trim().regex(/^\+?[0-9][0-9 -]{1,18}$/, 'Invalid phone number').nullable().optional(),
  slaAckHours: hours,
  slaResolveHours: hours,
  /** True stamps verified_at = now; false marks the row unconfirmed again. */
  verified: z.boolean().default(true),
});

export const spatialOverrideSchema = z.strictObject({
  osmAnchor: z.string().regex(OSM_ANCHOR_PATTERN),
  /** Null removes the local name and returns to the bundled one. */
  name: z.string().trim().min(2).max(100).nullable(),
  aliases: z.array(z.string().trim().min(1).max(60)).max(10).default([]),
});

export type FlagInput = z.infer<typeof flagSchema>;
export type ModerateInput = z.infer<typeof moderateSchema>;
export type MergeInput = z.infer<typeof mergeSchema>;
export type ContactPatchInput = z.infer<typeof contactPatchSchema>;
export type SpatialOverrideInput = z.infer<typeof spatialOverrideSchema>;

export type ModerationState = 'published' | 'flagged' | 'rejected';
export type FlagResult = { moderationState: ModerationState };

export type ModerationItem = {
  publicId: string;
  title: string;
  description: string;
  category: Category;
  status: IssueStatus;
  zoneCode: PublicIdZoneCode;
  moderationState: ModerationState;
  /** Anonymous reports cannot be suspended from here: identity escrow is not opened by this console. */
  isPseudonymous: boolean;
  flagCount: number;
  reasons: Partial<Record<FlagReason, number>>;
  notes: string[];
  evidence: Pick<EvidenceItem, 'url' | 'mediaType' | 'phase'>[];
};
export type PendingOverride = {
  publicId: string;
  title: string;
  status: IssueStatus;
  category: Category;
  note: string;
  requestedBy: string;
  requestedAt: number;
  canApprove: boolean;
};
export type ModerationQueue = { items: ModerationItem[]; overrides: PendingOverride[] };
export type MergeResult = { sourcePublicId: string; targetPublicId: string; observationCount: number };

export type AdminContact = {
  id: string;
  zoneCode: PublicIdZoneCode | null;
  category: Category | null;
  tier: number;
  roleTitle: string;
  officeName: string;
  officerName: string | null;
  email: string | null;
  phone: string | null;
  slaAckHours: number;
  slaResolveHours: number;
  verifiedAt: number | null;
  openReports: number;
  reportNotes: string[];
};

export type SpatialStatus = {
  sourceSha: string | null;
  buildings: number;
  unnamedBuildings: number;
  abandoned: number;
  assets: number;
  /** Bundled nitw.map against the seeded catalogue: what a re-seed would add or retire. */
  diff: { added: number; retired: { osmAnchor: string; issues: number }[]; renamed: number };
  overrides: { osmAnchor: string; name: string | null; aliases: string[] }[];
  pendingContactFlags: number;
  contacts: AdminContact[];
};
