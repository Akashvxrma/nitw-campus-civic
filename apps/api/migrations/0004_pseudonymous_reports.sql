-- Closes the pseudonymity leak: pseudonymous issue_reports rows carry no user FK.
-- D1 ignores foreign_keys=OFF; deferring keeps evidence_media.report_id valid across the table swap.
PRAGMA defer_foreign_keys = on;--> statement-breakpoint
CREATE TABLE `__new_issue_reports` (
	`id` text PRIMARY KEY NOT NULL,
	`issue_id` text NOT NULL,
	`author_user_id` text,
	`is_pseudonymous` integer DEFAULT false NOT NULL,
	`author_label` text NOT NULL,
	`kind` text NOT NULL,
	`body` text,
	`severity_vote` text,
	`reporter_hmac` text,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`issue_id`) REFERENCES `issues`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`author_user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "issue_reports_author_pseudonymity" CHECK((`is_pseudonymous` = 1 AND `author_user_id` IS NULL) OR (`is_pseudonymous` = 0 AND `author_user_id` IS NOT NULL))
);
--> statement-breakpoint
-- Backfill: existing pseudonymous rows lose their author link and get the anonymous label.
-- reporter_hmac stays NULL for old rows (the key is not available to SQL); creator checks also use issues.*.
INSERT INTO `__new_issue_reports`("id", "issue_id", "author_user_id", "is_pseudonymous", "author_label", "kind", "body", "severity_vote", "reporter_hmac", "created_at")
SELECT "id", "issue_id",
	CASE WHEN "is_pseudonymous" = 1 THEN NULL ELSE "author_user_id" END,
	"is_pseudonymous",
	CASE WHEN "is_pseudonymous" = 1 THEN 'Anonymous Campus Member' ELSE "author_label" END,
	"kind", "body", "severity_vote", NULL, "created_at"
FROM `issue_reports`;--> statement-breakpoint
DROP TABLE `issue_reports`;--> statement-breakpoint
ALTER TABLE `__new_issue_reports` RENAME TO `issue_reports`;--> statement-breakpoint
CREATE INDEX `issue_reports_issue_idx` ON `issue_reports` (`issue_id`,`created_at`);--> statement-breakpoint
CREATE UNIQUE INDEX `issue_reports_issue_voter_uq` ON `issue_reports` (`issue_id`,`reporter_hmac`) WHERE `reporter_hmac` IS NOT NULL;
