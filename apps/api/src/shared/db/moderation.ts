// Part 6 tables: flags, the two-moderator override, contact corrections, local building names and the audit log.
import { sql } from 'drizzle-orm';
import { check, index, integer, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core';
import { ARCHIVE_REASONS, FLAG_REASONS, MODERATION_ACTIONS, USER_ROLES } from '@nitw/shared';
import { createdAt, id, timestamp } from './columns';
import { issues, spatialAssets, users } from './core';
import { escalationContacts } from './support';

export const issueFlags = sqliteTable(
  'issue_flags',
  {
    id: id(),
    issueId: text('issue_id').notNull().references(() => issues.id),
    /** escrow.issueFlagHmac: per (issue, user), unrelated to the voter pseudonym. No user column. */
    reporterHmac: text('reporter_hmac').notNull(),
    reason: text('reason', { enum: FLAG_REASONS }).notNull(),
    note: text('note'),
    createdAt: createdAt(),
    /** Set by a moderator decision; only unreviewed flags count towards the threshold. */
    reviewedAt: timestamp('reviewed_at'),
  },
  (t) => [uniqueIndex('issue_flags_issue_voter_uq').on(t.issueId, t.reporterHmac)],
);

export const emergencyOverrides = sqliteTable(
  'emergency_overrides',
  {
    id: id(),
    issueId: text('issue_id').notNull().references(() => issues.id),
    resolutionCycle: integer('resolution_cycle').notNull(),
    requestedBy: text('requested_by').notNull().references(() => users.id),
    note: text('note').notNull(),
    requestedAt: timestamp('requested_at').notNull(),
    approvedBy: text('approved_by').references(() => users.id),
    approvedAt: timestamp('approved_at'),
  },
  (t) => [
    uniqueIndex('emergency_overrides_cycle_uq').on(t.issueId, t.resolutionCycle),
    check('emergency_overrides_two_people', sql`${t.approvedBy} IS NULL OR ${t.approvedBy} <> ${t.requestedBy}`),
  ],
);

export const contactReports = sqliteTable(
  'contact_reports',
  {
    id: id(),
    contactId: text('contact_id').notNull().references(() => escalationContacts.id),
    /** escrow.contactFlagHmac: per (contact, user). */
    reporterHmac: text('reporter_hmac').notNull(),
    note: text('note'),
    createdAt: createdAt(),
    resolvedAt: timestamp('resolved_at'),
  },
  (t) => [uniqueIndex('contact_reports_open_uq').on(t.contactId, t.reporterHmac).where(sql`resolved_at IS NULL`)],
);

/** Local names and aliases. Kept apart so re-seeding from vendor/nitw.map never loses them. */
export const spatialOverrides = sqliteTable('spatial_overrides', {
  osmAnchor: text('osm_anchor').primaryKey().references(() => spatialAssets.osmAnchor),
  name: text('name'),
  aliases: text('aliases', { mode: 'json' }).$type<string[]>().notNull(),
  updatedBy: text('updated_by').notNull().references(() => users.id),
  updatedAt: timestamp('updated_at').notNull(),
});

/** Governance trail (FR-27). Append-only by trigger. Never holds the suspended user's id. */
export const moderationActions = sqliteTable(
  'moderation_actions',
  {
    id: id(),
    issueId: text('issue_id').notNull().references(() => issues.id),
    moderatorUserId: text('moderator_user_id').notNull().references(() => users.id),
    action: text('action', { enum: [...MODERATION_ACTIONS, 'merge'] }).notNull(),
    reasonCode: text('reason_code', { enum: ARCHIVE_REASONS }),
    note: text('note'),
    createdAt: createdAt(),
  },
  (t) => [index('moderation_actions_issue_idx').on(t.issueId)],
);

/**
 * Part 8: who changed whose role and scope. Append-only by trigger (0010). moderation_actions is per issue
 * (issue_id NOT NULL), so role changes get their own trail. A NULL actor is the grant-role bootstrap script.
 */
export const roleGrants = sqliteTable(
  'role_grants',
  {
    id: id(),
    userId: text('user_id').notNull().references(() => users.id),
    actorUserId: text('actor_user_id').references(() => users.id),
    fromRole: text('from_role', { enum: USER_ROLES }),
    toRole: text('to_role', { enum: USER_ROLES }).notNull(),
    assignedZoneIds: text('assigned_zone_ids', { mode: 'json' }).$type<string[]>().notNull(),
    assignedCategories: text('assigned_categories', { mode: 'json' }).$type<string[]>().notNull(),
    note: text('note'),
    createdAt: createdAt(),
  },
  (t) => [index('role_grants_user_idx').on(t.userId)],
);
