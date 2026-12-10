CREATE TABLE `contact_reports` (
	`id` text PRIMARY KEY NOT NULL,
	`contact_id` text NOT NULL,
	`reporter_hmac` text NOT NULL,
	`note` text,
	`created_at` integer NOT NULL,
	`resolved_at` integer,
	FOREIGN KEY (`contact_id`) REFERENCES `escalation_contacts`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `contact_reports_open_uq` ON `contact_reports` (`contact_id`,`reporter_hmac`) WHERE resolved_at IS NULL;--> statement-breakpoint
CREATE TABLE `emergency_overrides` (
	`id` text PRIMARY KEY NOT NULL,
	`issue_id` text NOT NULL,
	`resolution_cycle` integer NOT NULL,
	`requested_by` text NOT NULL,
	`note` text NOT NULL,
	`requested_at` integer NOT NULL,
	`approved_by` text,
	`approved_at` integer,
	FOREIGN KEY (`issue_id`) REFERENCES `issues`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`requested_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`approved_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "emergency_overrides_two_people" CHECK("emergency_overrides"."approved_by" IS NULL OR "emergency_overrides"."approved_by" <> "emergency_overrides"."requested_by")
);
--> statement-breakpoint
CREATE UNIQUE INDEX `emergency_overrides_cycle_uq` ON `emergency_overrides` (`issue_id`,`resolution_cycle`);--> statement-breakpoint
CREATE TABLE `issue_flags` (
	`id` text PRIMARY KEY NOT NULL,
	`issue_id` text NOT NULL,
	`reporter_hmac` text NOT NULL,
	`reason` text NOT NULL,
	`note` text,
	`created_at` integer NOT NULL,
	`reviewed_at` integer,
	FOREIGN KEY (`issue_id`) REFERENCES `issues`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `issue_flags_issue_voter_uq` ON `issue_flags` (`issue_id`,`reporter_hmac`);--> statement-breakpoint
CREATE TABLE `moderation_actions` (
	`id` text PRIMARY KEY NOT NULL,
	`issue_id` text NOT NULL,
	`moderator_user_id` text NOT NULL,
	`action` text NOT NULL,
	`reason_code` text,
	`note` text,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`issue_id`) REFERENCES `issues`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`moderator_user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `moderation_actions_issue_idx` ON `moderation_actions` (`issue_id`);--> statement-breakpoint
CREATE TABLE `spatial_overrides` (
	`osm_anchor` text PRIMARY KEY NOT NULL,
	`name` text,
	`aliases` text NOT NULL,
	`updated_by` text NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`osm_anchor`) REFERENCES `spatial_assets`(`osm_anchor`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`updated_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
ALTER TABLE `escalation_contacts` ADD `department` text;--> statement-breakpoint
CREATE INDEX `evidence_media_key_idx` ON `evidence_media` (`storage_key`);--> statement-breakpoint
-- FR-27: the moderation trail is auditable, so it is append-only like status_history.
CREATE TRIGGER `moderation_actions_no_update` BEFORE UPDATE ON `moderation_actions`
BEGIN
  SELECT RAISE(ABORT, 'moderation_actions is append-only');
END;
--> statement-breakpoint
CREATE TRIGGER `moderation_actions_no_delete` BEFORE DELETE ON `moderation_actions`
BEGIN
  SELECT RAISE(ABORT, 'moderation_actions is append-only');
END;
