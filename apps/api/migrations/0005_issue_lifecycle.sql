ALTER TABLE `issues` ADD `resolution_cycle` integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE `issues` ADD `resolved_by_user_id` text REFERENCES users(id);--> statement-breakpoint
ALTER TABLE `issues` ADD `verified_at` integer;--> statement-breakpoint
ALTER TABLE `issues` ADD `chronic_reopen` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `issues` ADD `pending_photo_proof` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `issues` ADD `archive_reason` text;