import { sql } from 'drizzle-orm';
import { check, foreignKey, index, integer, real, sqliteTable, text } from 'drizzle-orm/sqlite-core';
import { ARCHIVE_REASONS, CATEGORIES, ISSUE_STATUSES, NOTIFICATION_FREQUENCIES, SEVERITIES, SNAP_TYPES, USER_ROLES } from '@nitw/shared';
import { bool, createdAt, id, timestamp } from './columns';

export const users = sqliteTable('users', {
  id: id(),
  emailDomain: text('email_domain', { enum: ['student.nitw.ac.in', 'nitw.ac.in'] }).notNull(),
  emailHash: text('email_hash').notNull().unique(),
  displayName: text('display_name').notNull(),
  role: text('role', { enum: USER_ROLES }).notNull().default('STUDENT'),
  assignedZoneIds: text('assigned_zone_ids', { mode: 'json' }).$type<string[]>(),
  assignedCategories: text('assigned_categories', { mode: 'json' }).$type<string[]>(),
  defaultAnonymous: bool('default_anonymous').notNull().default(false),
  reputationScore: integer('reputation_score').notNull().default(0),
  isSuspendedUntil: timestamp('is_suspended_until'),
  notificationFrequency: text('notification_frequency', { enum: NOTIFICATION_FREQUENCIES }).notNull().default('INSTANT'),
  createdAt: createdAt(),
});

/** SRS names this table but not its columns; this is the minimum mapping. */
export const reporterIdentityEscrow = sqliteTable('reporter_identity_escrow', {
  reporterHmac: text('reporter_hmac').primaryKey(),
  encryptedUserId: text('encrypted_user_id').notNull(),
  createdAt: createdAt(),
});

export const zones = sqliteTable('zones', {
  zoneCode: text('zone_code').primaryKey(),
  name: text('name').notNull(),
  shortLabel: text('short_label').notNull(),
  geojsonPolygon: text('geojson_polygon', { mode: 'json' }).notNull(),
  centroidLat: real('centroid_lat').notNull(),
  centroidLng: real('centroid_lng').notNull(),
  bbox: text('bbox', { mode: 'json' }).$type<[number, number, number, number]>().notNull(),
  displayOrder: integer('display_order').notNull(),
  updatedAt: timestamp('updated_at').notNull(),
});

export const spatialAssets = sqliteTable(
  'spatial_assets',
  {
    osmAnchor: text('osm_anchor').primaryKey(),
    assetType: text('asset_type', { enum: ['BUILDING', 'ROAD', 'AMENITY'] }).notNull(),
    zoneCode: text('zone_code').notNull().references(() => zones.zoneCode),
    osmName: text('osm_name'),
    overrideName: text('override_name'),
    aliases: text('aliases', { mode: 'json' }).$type<string[]>(),
    buildingCategory: text('building_category'),
    levels: integer('levels'),
    isAbandoned: bool('is_abandoned').notNull().default(false),
    centroidLat: real('centroid_lat').notNull(),
    centroidLng: real('centroid_lng').notNull(),
    lastSyncedSha: text('last_synced_sha'),
  },
  (t) => [index('spatial_assets_zone_idx').on(t.zoneCode)],
);

export const issues = sqliteTable(
  'issues',
  {
    id: id(),
    publicId: text('public_id').notNull().unique(),
    category: text('category', { enum: CATEGORIES }).notNull(),
    title: text('title', { length: 120 }).notNull(),
    description: text('description', { length: 2000 }).notNull(),
    severity: text('severity', { enum: SEVERITIES }).notNull(),
    status: text('status', { enum: ISSUE_STATUSES }).notNull().default('Open'),
    moderationState: text('moderation_state', { enum: ['published', 'flagged', 'rejected'] })
      .notNull()
      .default('published'),
    zoneCode: text('zone_code').notNull().references(() => zones.zoneCode),
    osmAnchor: text('osm_anchor').references(() => spatialAssets.osmAnchor),
    snapType: text('snap_type', { enum: SNAP_TYPES }).notNull(),
    floorLevel: integer('floor_level'),
    roomLabel: text('room_label'),
    latitude: real('latitude').notNull(),
    longitude: real('longitude').notNull(),
    h3Res12: text('h3_res12'),
    creatorUserId: text('creator_user_id').references(() => users.id),
    isPseudonymous: bool('is_pseudonymous').notNull().default(false),
    reporterHmac: text('reporter_hmac'),
    primaryImageKey: text('primary_image_key'),
    observationCount: integer('observation_count').notNull().default(1),
    verifiedCount: integer('verified_count').notNull().default(0),
    disputedCount: integer('disputed_count').notNull().default(0),
    reopenCount: integer('reopen_count').notNull().default(0),
    /** FR-16: votes count per cycle; each reopen starts a new one. */
    resolutionCycle: integer('resolution_cycle').notNull().default(1),
    /** Conflict-of-interest guard: whoever resolved the current cycle cannot verify it. Staff only, never a reporter. */
    resolvedByUserId: text('resolved_by_user_id').references(() => users.id),
    verifiedAt: timestamp('verified_at'),
    chronicReopen: bool('chronic_reopen').notNull().default(false),
    pendingPhotoProof: bool('pending_photo_proof').notNull().default(false),
    archiveReason: text('archive_reason', { enum: ARCHIVE_REASONS }),
    slaDueAt: timestamp('sla_due_at'),
    /** Start of the current SLA window; escalation thresholds are shares of (due - start). */
    slaStartedAt: timestamp('sla_started_at'),
    /** FR-24 WAITING_PARTS: the clock is stopped until then; at most SLA.pauseCapDays in total. */
    slaPausedUntil: timestamp('sla_paused_until'),
    slaPauseReason: text('sla_pause_reason', { enum: ['WAITING_PARTS'] }),
    waitingPartsEta: timestamp('waiting_parts_eta'),
    slaPauseTotalDays: integer('sla_pause_total_days').notNull().default(0),
    escalationTier: integer('escalation_tier').notNull().default(1),
    externalTicketRef: text('external_ticket_ref'),
    mergedIntoIssueId: text('merged_into_issue_id'),
    createdAt: createdAt(),
    updatedAt: timestamp('updated_at').notNull().$defaultFn(() => new Date()).$onUpdateFn(() => new Date()),
    acknowledgedAt: timestamp('acknowledged_at'),
    resolvedAt: timestamp('resolved_at'),
    lastObservedAt: timestamp('last_observed_at'),
  },
  (t) => [
    foreignKey({ columns: [t.mergedIntoIssueId], foreignColumns: [t.id] }),
    check('issues_escalation_tier_range', sql`${t.escalationTier} BETWEEN 1 AND 4`),
    index('issues_zone_status_idx').on(t.zoneCode, t.status),
    index('issues_anchor_floor_idx').on(t.osmAnchor, t.floorLevel),
    index('issues_status_sla_idx').on(t.status, t.slaDueAt),
    index('issues_creator_idx').on(t.creatorUserId),
    // FR-11 outdoor dedupe: category equality, then a latitude range (the bounding-box prefilter).
    index('issues_category_lat_idx').on(t.category, t.latitude),
  ],
);
