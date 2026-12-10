// Part 5 request bodies (validated at the API boundary) and response shapes shared with the web app.
import { z } from 'zod';
import type { Category, IssueStatus, PublicIdZoneCode, Severity } from './constants';
import { PUBLIC_ID_ZONE_CODES } from './constants';
import { categorySchema, issueStatusSchema, publicIdSchema } from './schemas';
import type { SlaProgress } from './sla';

export const NOTIFICATION_FREQUENCIES = ['INSTANT', 'DAILY_DIGEST', 'IN_APP_ONLY'] as const;
export type NotificationFrequency = (typeof NOTIFICATION_FREQUENCIES)[number];

export const NOTIFICATION_TYPES = ['ASSIGNED', 'STATUS_CHANGE', 'VERIFY_FIX', 'REOPENED', 'CHRONIC_REOPEN', 'SLA_ESCALATED'] as const;
export type NotificationType = (typeof NOTIFICATION_TYPES)[number];

/** FR-25 edge case: above this many corroborations, delivery goes out as one broadcast, not one send each. */
export const MASS_OUTAGE_OBSERVATIONS = 50;
export const BULK_MAX = 50;
export const TRANSFER_NOTE_MIN = 5;
export const ESCALATE_CHANNELS = ['EMAIL', 'PHONE', 'WHATSAPP'] as const;

const zoneSchema = z.enum(PUBLIC_ID_ZONE_CODES);

export const triageQuerySchema = z.object({
  status: issueStatusSchema.optional(),
  category: categorySchema.optional(),
  zone: zoneSchema.optional(),
  overdue: z.enum(['true', 'false']).optional(),
});

export const bulkAcknowledgeSchema = z.strictObject({ publicIds: z.array(publicIdSchema).min(1).max(BULK_MAX) });

export const ticketSchema = z
  .strictObject({
    externalTicketRef: z.string().trim().min(1).max(60).optional(),
    // Bounded (year 2100) so the date can always be formatted.
    waitingParts: z.strictObject({ eta: z.number().int().positive().max(4_102_444_800_000), note: z.string().trim().max(300).default('') }).optional(),
  })
  .refine((v) => v.externalTicketRef !== undefined || v.waitingParts !== undefined, 'Give a ticket number or a parts ETA');

export const reassignSchema = z.strictObject({
  zoneCode: zoneSchema,
  category: categorySchema,
  note: z.string().trim().min(TRANSFER_NOTE_MIN).max(300),
});

export const escalateSchema = z.strictObject({
  tier: z.number().int().min(1).max(4).optional(),
  channel: z.enum(ESCALATE_CHANNELS).default('EMAIL'),
});

export const preferencesSchema = z.strictObject({ frequency: z.enum(NOTIFICATION_FREQUENCIES) });
export const notificationParamSchema = z.object({ id: z.string().regex(/^[A-Za-z0-9-]{1,64}$/, 'Invalid id') });

export type TriageQuery = z.infer<typeof triageQuerySchema>;
export type TicketInput = z.infer<typeof ticketSchema>;
export type ReassignInput = z.infer<typeof reassignSchema>;
export type EscalateInput = z.infer<typeof escalateSchema>;

/** One rung of the campus escalation ladder ("Know Your Zone"). Office details only, never a reporter. */
export type LadderContact = {
  tier: number;
  roleTitle: string;
  officeName: string;
  officerName: string | null;
  email: string | null;
  phone: string | null;
  whatsappEnabled: boolean;
  /** False: a placeholder the institute has not confirmed. */
  verified: boolean;
};

export type TriageItem = {
  publicId: string;
  title: string;
  category: Category;
  severity: Severity;
  status: IssueStatus;
  zoneCode: PublicIdZoneCode;
  locationName: string | null;
  floorLevel: number | null;
  roomLabel: string | null;
  observationCount: number;
  createdAt: number;
  externalTicketRef: string | null;
  waitingPartsEta: number | null;
  chronicReopen: boolean;
  priorityScore: number;
  escalationTier: number;
  sla: SlaProgress | null;
};
export type TriageList = { items: TriageItem[]; total: number };
export type BulkAcknowledgeResult = { acknowledged: string[]; skipped: string[] };

export type NotificationItem = {
  id: string;
  type: NotificationType;
  title: string;
  body: string;
  publicId: string | null;
  readAt: number | null;
  createdAt: number;
};
export type NotificationList = { items: NotificationItem[]; unread: number; frequency: NotificationFrequency };

export type MyIssue = {
  publicId: string;
  title: string;
  category: Category;
  status: IssueStatus;
  observationCount: number;
  updatedAt: number;
  sla: SlaProgress | null;
};
export type MyReports = { reported: MyIssue[]; watching: MyIssue[] };
