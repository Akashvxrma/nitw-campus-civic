import { sql } from 'drizzle-orm';
import { check, index, integer, real, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core';
import { CATEGORIES, DEPARTMENTS, ISSUE_STATUSES, MEDIA_TYPES, NOTIFICATION_TYPES, REPORT_KINDS, SEVERITIES, STATUS_EVENTS, USER_ROLES } from '@nitw/shared';
import { bool, createdAt, id, timestamp } from './columns';
import { issues, users, zones } from './core';

const issueId = () => text('issue_id').notNull().references(() => issues.id);

export const issueReports = sqliteTable(
  'issue_reports',
  {
    id: id(),
    issueId: issueId(),
    /** NULL exactly when pseudonymous: no user FK may sit on an anonymous row (CHECK below). */
    authorUserId: text('author_user_id').references(() => users.id),
    isPseudonymous: bool('is_pseudonymous').notNull().default(false),
    authorLabel: text('author_label').notNull(),
    kind: text('kind', { enum: REPORT_KINDS }).notNull(),
    body: text('body'),
    severityVote: text('severity_vote', { enum: SEVERITIES }),
    /** Per-issue voter pseudonym (escrow.issueVoterHmac) on corroborations only; never joinable across issues. */
    reporterHmac: text('reporter_hmac'),
    createdAt: createdAt(),
  },
  (t) => [
    index('issue_reports_issue_idx').on(t.issueId, t.createdAt),
    // /my-reports "watching": named observations by one user.
    index('issue_reports_author_idx').on(t.authorUserId),
    // One corroboration (the initial report or an observation) per person per issue, enforced by the database.
    uniqueIndex('issue_reports_issue_voter_uq')
      .on(t.issueId, t.reporterHmac)
      .where(sql`${t.reporterHmac} IS NOT NULL`),
    check(
      'issue_reports_author_pseudonymity',
      sql`(${t.isPseudonymous} = 1 AND ${t.authorUserId} IS NULL) OR (${t.isPseudonymous} = 0 AND ${t.authorUserId} IS NOT NULL)`,
    ),
  ],
);

export const evidenceMedia = sqliteTable(
  'evidence_media',
  {
    id: id(),
    issueId: issueId(),
    reportId: text('report_id').references(() => issueReports.id),
    storageKey: text('storage_key').notNull(),
    publicUrl: text('public_url').notNull(),
    mediaType: text('media_type', { enum: MEDIA_TYPES }).notNull(),
    phase: text('phase', { enum: ['BEFORE', 'OBSERVATION', 'AFTER'] }).notNull(),
    bytes: integer('bytes').notNull(),
    width: integer('width'),
    height: integer('height'),
    redactedClientSide: bool('redacted_client_side').notNull().default(false),
    lat: real('lat'),
    lng: real('lng'),
    accuracyM: real('accuracy_m'),
    createdAt: createdAt(),
  },
  (t) => [
    index('evidence_media_issue_idx').on(t.issueId, t.phase),
    // Moderation takedown check on every evidence read.
    index('evidence_media_key_idx').on(t.storageKey),
  ],
);

export const statusHistory = sqliteTable(
  'status_history',
  {
    id: id(),
    issueId: issueId(),
    eventType: text('event_type', { enum: STATUS_EVENTS }).notNull(),
    fromStatus: text('from_status', { enum: ISSUE_STATUSES }),
    toStatus: text('to_status', { enum: ISSUE_STATUSES }),
    note: text('note'),
    actorRole: text('actor_role', { enum: USER_ROLES }),
    actorLabel: text('actor_label').notNull(),
    createdAt: createdAt(),
  },
  (t) => [index('status_history_issue_idx').on(t.issueId, t.createdAt)],
);

export const verifications = sqliteTable(
  'verifications',
  {
    id: id(),
    issueId: issueId(),
    resolutionCycle: integer('resolution_cycle').notNull(),
    userId: text('user_id').notNull().references(() => users.id),
    verdict: text('verdict', { enum: ['VERIFIED', 'STILL_BROKEN'] }).notNull(),
    comment: text('comment'),
    evidenceMediaId: text('evidence_media_id').references(() => evidenceMedia.id),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex('verifications_issue_cycle_user_uq').on(t.issueId, t.resolutionCycle, t.userId)],
);

export const aiAnalyses = sqliteTable('ai_analyses', {
  id: id(),
  issueId: text('issue_id').references(() => issues.id),
  /** NULL while a draft is unfiled: evidence rows exist only once an issue does. */
  evidenceMediaId: text('evidence_media_id').references(() => evidenceMedia.id),
  /** Per-analysis keyed tag of who may claim a draft suggestion; cleared when it is linked to an issue. */
  ownerTag: text('owner_tag'),
  modelName: text('model_name').notNull(),
  suggestedCategory: text('suggested_category', { enum: CATEGORIES }),
  suggestedSeverity: text('suggested_severity', { enum: SEVERITIES }),
  confidence: real('confidence'),
  bboxesJson: text('bboxes_json', { mode: 'json' }),
  userAccepted: bool('user_accepted'),
  createdAt: createdAt(),
});

export const escalationContacts = sqliteTable(
  'escalation_contacts',
  {
    id: id(),
    zoneCode: text('zone_code').references(() => zones.zoneCode),
    category: text('category', { enum: CATEGORIES }),
    tier: integer('tier').notNull(),
    roleTitle: text('role_title').notNull(),
    officeName: text('office_name').notNull(),
    officerName: text('officer_name'),
    email: text('email'),
    phone: text('phone'),
    whatsappEnabled: bool('whatsapp_enabled').notNull().default(false),
    slaAckHours: integer('sla_ack_hours').notNull(),
    slaResolveHours: integer('sla_resolve_hours').notNull(),
    verifiedAt: timestamp('verified_at'),
    active: bool('active').notNull().default(true),
    /** Directory grouping for rows that are not escalation rungs (tier 0). NULL: derived from zone and category. */
    department: text('department', { enum: DEPARTMENTS }),
  },
  (t) => [index('escalation_contacts_route_idx').on(t.zoneCode, t.category, t.tier)],
);

export const escalationLogs = sqliteTable(
  'escalation_logs',
  {
    id: id(),
    issueId: issueId(),
    contactId: text('contact_id').notNull().references(() => escalationContacts.id),
    tier: integer('tier').notNull(),
    channel: text('channel').notNull(),
    triggeredBy: text('triggered_by', { enum: ['AUTO_SLA', 'USER_TAP'] }).notNull(),
    createdAt: createdAt(),
  },
  (t) => [index('escalation_logs_issue_idx').on(t.issueId)],
);

export const notifications = sqliteTable(
  'notifications',
  {
    id: id(),
    userId: text('user_id').notNull().references(() => users.id),
    issueId: text('issue_id').references(() => issues.id),
    type: text('type', { enum: NOTIFICATION_TYPES }).notNull(),
    title: text('title').notNull(),
    body: text('body').notNull(),
    readAt: timestamp('read_at'),
    createdAt: createdAt(),
    /** NULL while an outbound (email/push) copy is still owed. Set at once for IN_APP_ONLY users. */
    dispatchedAt: timestamp('dispatched_at'),
  },
  (t) => [
    index('notifications_user_idx').on(t.userId, t.readAt),
    index('notifications_pending_idx').on(t.userId).where(sql`dispatched_at IS NULL`),
  ],
);
