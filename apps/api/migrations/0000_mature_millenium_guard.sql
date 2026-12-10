CREATE TABLE `issues` (
	`id` text PRIMARY KEY NOT NULL,
	`public_id` text NOT NULL,
	`category` text NOT NULL,
	`title` text(120) NOT NULL,
	`description` text(2000) NOT NULL,
	`severity` text NOT NULL,
	`status` text DEFAULT 'Open' NOT NULL,
	`moderation_state` text DEFAULT 'published' NOT NULL,
	`zone_code` text NOT NULL,
	`osm_anchor` text,
	`snap_type` text NOT NULL,
	`floor_level` integer,
	`room_label` text,
	`latitude` real NOT NULL,
	`longitude` real NOT NULL,
	`h3_res12` text,
	`creator_user_id` text,
	`is_pseudonymous` integer DEFAULT false NOT NULL,
	`reporter_hmac` text,
	`primary_image_key` text,
	`observation_count` integer DEFAULT 1 NOT NULL,
	`verified_count` integer DEFAULT 0 NOT NULL,
	`disputed_count` integer DEFAULT 0 NOT NULL,
	`reopen_count` integer DEFAULT 0 NOT NULL,
	`sla_due_at` integer,
	`escalation_tier` integer DEFAULT 1 NOT NULL,
	`external_ticket_ref` text,
	`merged_into_issue_id` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`acknowledged_at` integer,
	`resolved_at` integer,
	`last_observed_at` integer,
	FOREIGN KEY (`zone_code`) REFERENCES `zones`(`zone_code`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`osm_anchor`) REFERENCES `spatial_assets`(`osm_anchor`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`creator_user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`merged_into_issue_id`) REFERENCES `issues`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "issues_escalation_tier_range" CHECK("issues"."escalation_tier" BETWEEN 1 AND 4)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `issues_public_id_unique` ON `issues` (`public_id`);--> statement-breakpoint
CREATE INDEX `issues_zone_status_idx` ON `issues` (`zone_code`,`status`);--> statement-breakpoint
CREATE INDEX `issues_anchor_floor_idx` ON `issues` (`osm_anchor`,`floor_level`);--> statement-breakpoint
CREATE INDEX `issues_status_sla_idx` ON `issues` (`status`,`sla_due_at`);--> statement-breakpoint
CREATE INDEX `issues_creator_idx` ON `issues` (`creator_user_id`);--> statement-breakpoint
CREATE TABLE `reporter_identity_escrow` (
	`reporter_hmac` text PRIMARY KEY NOT NULL,
	`encrypted_user_id` text NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `spatial_assets` (
	`osm_anchor` text PRIMARY KEY NOT NULL,
	`asset_type` text NOT NULL,
	`zone_code` text NOT NULL,
	`osm_name` text,
	`override_name` text,
	`aliases` text,
	`building_category` text,
	`levels` integer,
	`is_abandoned` integer DEFAULT false NOT NULL,
	`centroid_lat` real NOT NULL,
	`centroid_lng` real NOT NULL,
	`last_synced_sha` text,
	FOREIGN KEY (`zone_code`) REFERENCES `zones`(`zone_code`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `spatial_assets_zone_idx` ON `spatial_assets` (`zone_code`);--> statement-breakpoint
CREATE TABLE `users` (
	`id` text PRIMARY KEY NOT NULL,
	`email_domain` text NOT NULL,
	`email_hash` text NOT NULL,
	`display_name` text NOT NULL,
	`role` text DEFAULT 'STUDENT' NOT NULL,
	`assigned_zone_ids` text,
	`assigned_categories` text,
	`default_anonymous` integer DEFAULT false NOT NULL,
	`reputation_score` integer DEFAULT 0 NOT NULL,
	`is_suspended_until` integer,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `users_email_hash_unique` ON `users` (`email_hash`);--> statement-breakpoint
CREATE TABLE `zones` (
	`zone_code` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`short_label` text NOT NULL,
	`geojson_polygon` text NOT NULL,
	`centroid_lat` real NOT NULL,
	`centroid_lng` real NOT NULL,
	`bbox` text NOT NULL,
	`display_order` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `ai_analyses` (
	`id` text PRIMARY KEY NOT NULL,
	`issue_id` text,
	`evidence_media_id` text NOT NULL,
	`model_name` text NOT NULL,
	`suggested_category` text,
	`suggested_severity` text,
	`confidence` real,
	`bboxes_json` text,
	`user_accepted` integer,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`issue_id`) REFERENCES `issues`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`evidence_media_id`) REFERENCES `evidence_media`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `escalation_contacts` (
	`id` text PRIMARY KEY NOT NULL,
	`zone_code` text,
	`category` text,
	`tier` integer NOT NULL,
	`role_title` text NOT NULL,
	`office_name` text NOT NULL,
	`officer_name` text,
	`email` text,
	`phone` text,
	`whatsapp_enabled` integer DEFAULT false NOT NULL,
	`sla_ack_hours` integer NOT NULL,
	`sla_resolve_hours` integer NOT NULL,
	`verified_at` integer,
	`active` integer DEFAULT true NOT NULL,
	FOREIGN KEY (`zone_code`) REFERENCES `zones`(`zone_code`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `escalation_contacts_route_idx` ON `escalation_contacts` (`zone_code`,`category`,`tier`);--> statement-breakpoint
CREATE TABLE `escalation_logs` (
	`id` text PRIMARY KEY NOT NULL,
	`issue_id` text NOT NULL,
	`contact_id` text NOT NULL,
	`tier` integer NOT NULL,
	`channel` text NOT NULL,
	`triggered_by` text NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`issue_id`) REFERENCES `issues`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`contact_id`) REFERENCES `escalation_contacts`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `escalation_logs_issue_idx` ON `escalation_logs` (`issue_id`);--> statement-breakpoint
CREATE TABLE `evidence_media` (
	`id` text PRIMARY KEY NOT NULL,
	`issue_id` text NOT NULL,
	`report_id` text,
	`storage_key` text NOT NULL,
	`public_url` text NOT NULL,
	`media_type` text NOT NULL,
	`phase` text NOT NULL,
	`bytes` integer NOT NULL,
	`width` integer,
	`height` integer,
	`redacted_client_side` integer DEFAULT false NOT NULL,
	`lat` real,
	`lng` real,
	`accuracy_m` real,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`issue_id`) REFERENCES `issues`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`report_id`) REFERENCES `issue_reports`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `evidence_media_issue_idx` ON `evidence_media` (`issue_id`,`phase`);--> statement-breakpoint
CREATE TABLE `issue_reports` (
	`id` text PRIMARY KEY NOT NULL,
	`issue_id` text NOT NULL,
	`author_user_id` text NOT NULL,
	`is_pseudonymous` integer DEFAULT false NOT NULL,
	`author_label` text NOT NULL,
	`kind` text NOT NULL,
	`body` text,
	`severity_vote` text,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`issue_id`) REFERENCES `issues`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`author_user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `issue_reports_issue_idx` ON `issue_reports` (`issue_id`,`created_at`);--> statement-breakpoint
CREATE TABLE `notifications` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`issue_id` text,
	`type` text NOT NULL,
	`title` text NOT NULL,
	`body` text NOT NULL,
	`read_at` integer,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`issue_id`) REFERENCES `issues`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `notifications_user_idx` ON `notifications` (`user_id`,`read_at`);--> statement-breakpoint
CREATE TABLE `status_history` (
	`id` text PRIMARY KEY NOT NULL,
	`issue_id` text NOT NULL,
	`event_type` text NOT NULL,
	`from_status` text,
	`to_status` text,
	`note` text,
	`actor_role` text,
	`actor_label` text NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`issue_id`) REFERENCES `issues`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `status_history_issue_idx` ON `status_history` (`issue_id`,`created_at`);--> statement-breakpoint
CREATE TABLE `verifications` (
	`id` text PRIMARY KEY NOT NULL,
	`issue_id` text NOT NULL,
	`resolution_cycle` integer NOT NULL,
	`user_id` text NOT NULL,
	`verdict` text NOT NULL,
	`comment` text,
	`evidence_media_id` text,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`issue_id`) REFERENCES `issues`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`evidence_media_id`) REFERENCES `evidence_media`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `verifications_issue_cycle_user_uq` ON `verifications` (`issue_id`,`resolution_cycle`,`user_id`);