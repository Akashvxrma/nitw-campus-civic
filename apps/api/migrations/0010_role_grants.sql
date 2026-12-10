CREATE TABLE `role_grants` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`actor_user_id` text,
	`from_role` text,
	`to_role` text NOT NULL,
	`assigned_zone_ids` text NOT NULL,
	`assigned_categories` text NOT NULL,
	`note` text,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`actor_user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `role_grants_user_idx` ON `role_grants` (`user_id`);--> statement-breakpoint
-- Append-only, like status_history (0001): no update, no delete, no INSERT OR REPLACE.
CREATE TRIGGER `role_grants_no_update` BEFORE UPDATE ON `role_grants`
BEGIN
  SELECT RAISE(ABORT, 'role_grants is append-only');
END;
--> statement-breakpoint
CREATE TRIGGER `role_grants_no_delete` BEFORE DELETE ON `role_grants`
BEGIN
  SELECT RAISE(ABORT, 'role_grants is append-only');
END;
--> statement-breakpoint
CREATE TRIGGER `role_grants_no_replace` BEFORE INSERT ON `role_grants`
WHEN EXISTS (SELECT 1 FROM `role_grants` WHERE `id` = NEW.`id`)
BEGIN
  SELECT RAISE(ABORT, 'role_grants is append-only');
END;
