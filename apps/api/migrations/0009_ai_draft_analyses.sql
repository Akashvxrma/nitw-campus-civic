PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_ai_analyses` (
	`id` text PRIMARY KEY NOT NULL,
	`issue_id` text,
	`evidence_media_id` text,
	`owner_tag` text,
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
INSERT INTO `__new_ai_analyses`("id", "issue_id", "evidence_media_id", "owner_tag", "model_name", "suggested_category", "suggested_severity", "confidence", "bboxes_json", "user_accepted", "created_at") SELECT "id", "issue_id", "evidence_media_id", NULL, "model_name", "suggested_category", "suggested_severity", "confidence", "bboxes_json", "user_accepted", "created_at" FROM `ai_analyses`;--> statement-breakpoint
DROP TABLE `ai_analyses`;--> statement-breakpoint
ALTER TABLE `__new_ai_analyses` RENAME TO `ai_analyses`;--> statement-breakpoint
PRAGMA foreign_keys=ON;