ALTER TABLE `issues` ADD `sla_started_at` integer;--> statement-breakpoint
ALTER TABLE `issues` ADD `sla_paused_until` integer;--> statement-breakpoint
ALTER TABLE `issues` ADD `sla_pause_reason` text;--> statement-breakpoint
ALTER TABLE `issues` ADD `waiting_parts_eta` integer;--> statement-breakpoint
ALTER TABLE `issues` ADD `sla_pause_total_days` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `users` ADD `notification_frequency` text DEFAULT 'INSTANT' NOT NULL;--> statement-breakpoint
ALTER TABLE `notifications` ADD `dispatched_at` integer;--> statement-breakpoint
CREATE INDEX `notifications_pending_idx` ON `notifications` (`user_id`) WHERE dispatched_at IS NULL;--> statement-breakpoint
CREATE INDEX `issue_reports_author_idx` ON `issue_reports` (`author_user_id`);--> statement-breakpoint
-- Backfill (hand-written): reopened issues already carry a 24 h due date; everything else gets the FR-24 schedule.
UPDATE `issues` SET `sla_started_at` = CASE WHEN `sla_due_at` IS NULL THEN `created_at` ELSE `sla_due_at` - 86400000 END
WHERE `sla_started_at` IS NULL;--> statement-breakpoint
UPDATE `issues` SET `sla_due_at` = `sla_started_at` + 3600000 * CASE
  WHEN `severity` = 'high' OR `category` = 'SAFETY_HAZARD' THEN 24
  WHEN `severity` = 'medium' THEN 48
  WHEN `category` IN ('ROAD_PATHWAY', 'TREE_GROUNDS') THEN 336
  ELSE 168 END
WHERE `sla_due_at` IS NULL;
