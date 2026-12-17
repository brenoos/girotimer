CREATE TABLE `drills` (
	`id` text PRIMARY KEY NOT NULL,
	`kind` text NOT NULL,
	`case_name` text,
	`scramble` text NOT NULL,
	`time_ms` integer NOT NULL,
	`recognition_ms` integer,
	`turns` integer,
	`shortest` integer,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `drills_kind_case_created_idx` ON `drills` (`kind`,`case_name`,`created_at`);--> statement-breakpoint
ALTER TABLE `sync_state` ADD `drills_revision` integer DEFAULT 0 NOT NULL;
--> statement-breakpoint
-- Drills are noted in `sync_outbox` the same way as sessions and solves (see
-- 0001_account_sync), and wait there for as long as the account's server
-- doesn't know them.
DROP TRIGGER IF EXISTS `sync_drills_insert`;
--> statement-breakpoint
CREATE TRIGGER `sync_drills_insert` AFTER INSERT ON `drills`
WHEN (SELECT `applying` FROM `sync_state` WHERE `id` = 1) = 0
BEGIN
	DELETE FROM `sync_outbox` WHERE `kind` = 'drill' AND `row_id` = NEW.`id`;
	INSERT INTO `sync_outbox` (`kind`, `row_id`, `changed_at`, `deleted`)
	VALUES ('drill', NEW.`id`, CAST(ROUND((julianday('now') - 2440587.5) * 86400000.0) AS INTEGER), 0);
END;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `sync_drills_update`;
--> statement-breakpoint
CREATE TRIGGER `sync_drills_update` AFTER UPDATE ON `drills`
WHEN (SELECT `applying` FROM `sync_state` WHERE `id` = 1) = 0
BEGIN
	DELETE FROM `sync_outbox` WHERE `kind` = 'drill' AND `row_id` = NEW.`id`;
	INSERT INTO `sync_outbox` (`kind`, `row_id`, `changed_at`, `deleted`)
	VALUES ('drill', NEW.`id`, CAST(ROUND((julianday('now') - 2440587.5) * 86400000.0) AS INTEGER), 0);
END;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `sync_drills_delete`;
--> statement-breakpoint
CREATE TRIGGER `sync_drills_delete` AFTER DELETE ON `drills`
WHEN (SELECT `applying` FROM `sync_state` WHERE `id` = 1) = 0
BEGIN
	DELETE FROM `sync_outbox` WHERE `kind` = 'drill' AND `row_id` = OLD.`id`;
	INSERT INTO `sync_outbox` (`kind`, `row_id`, `changed_at`, `deleted`)
	VALUES ('drill', OLD.`id`, CAST(ROUND((julianday('now') - 2440587.5) * 86400000.0) AS INTEGER), 1);
END;
