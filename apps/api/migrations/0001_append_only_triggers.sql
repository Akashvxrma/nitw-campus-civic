-- NFR-07: audit rows are append-only. The BEFORE INSERT trigger closes INSERT OR REPLACE,
-- which deletes the old row without firing delete triggers.
CREATE TRIGGER `status_history_no_update` BEFORE UPDATE ON `status_history`
BEGIN
  SELECT RAISE(ABORT, 'status_history is append-only');
END;
--> statement-breakpoint
CREATE TRIGGER `status_history_no_delete` BEFORE DELETE ON `status_history`
BEGIN
  SELECT RAISE(ABORT, 'status_history is append-only');
END;
--> statement-breakpoint
CREATE TRIGGER `status_history_no_replace` BEFORE INSERT ON `status_history`
WHEN EXISTS (SELECT 1 FROM `status_history` WHERE `id` = NEW.`id`)
BEGIN
  SELECT RAISE(ABORT, 'status_history is append-only');
END;
--> statement-breakpoint
CREATE TRIGGER `escalation_logs_no_update` BEFORE UPDATE ON `escalation_logs`
BEGIN
  SELECT RAISE(ABORT, 'escalation_logs is append-only');
END;
--> statement-breakpoint
CREATE TRIGGER `escalation_logs_no_delete` BEFORE DELETE ON `escalation_logs`
BEGIN
  SELECT RAISE(ABORT, 'escalation_logs is append-only');
END;
--> statement-breakpoint
CREATE TRIGGER `escalation_logs_no_replace` BEFORE INSERT ON `escalation_logs`
WHEN EXISTS (SELECT 1 FROM `escalation_logs` WHERE `id` = NEW.`id`)
BEGIN
  SELECT RAISE(ABORT, 'escalation_logs is append-only');
END;
