DROP TABLE IF EXISTS `sync_outbox`;
--> statement-breakpoint
DROP TABLE IF EXISTS `sync_state`;
--> statement-breakpoint
CREATE TABLE `sync_outbox` (
	`sequence` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`kind` text NOT NULL,
	`row_id` text NOT NULL,
	`changed_at` integer NOT NULL,
	`deleted` integer DEFAULT false NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `sync_outbox_row_idx` ON `sync_outbox` (`kind`,`row_id`);--> statement-breakpoint
CREATE TABLE `sync_state` (
	`id` integer PRIMARY KEY NOT NULL,
	`account_id` text,
	`device_id` text,
	`revision` integer DEFAULT 0 NOT NULL,
	`applying` integer DEFAULT false NOT NULL
);
--> statement-breakpoint
-- Every change to a session or a solve is noted in `sync_outbox`, except the
-- ones that come from the server (`sync_state.applying`). The delete before
-- the insert (instead of INSERT OR REPLACE) is on purpose: a conflict clause
-- in the statement that fired the trigger would override the trigger's own.
INSERT INTO `sync_state` (`id`) VALUES (1);
--> statement-breakpoint
DROP TRIGGER IF EXISTS `sync_sessions_insert`;
--> statement-breakpoint
CREATE TRIGGER `sync_sessions_insert` AFTER INSERT ON `sessions`
WHEN (SELECT `applying` FROM `sync_state` WHERE `id` = 1) = 0
BEGIN
	DELETE FROM `sync_outbox` WHERE `kind` = 'session' AND `row_id` = NEW.`id`;
	INSERT INTO `sync_outbox` (`kind`, `row_id`, `changed_at`, `deleted`)
	VALUES ('session', NEW.`id`, CAST(ROUND((julianday('now') - 2440587.5) * 86400000.0) AS INTEGER), 0);
END;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `sync_sessions_update`;
--> statement-breakpoint
CREATE TRIGGER `sync_sessions_update` AFTER UPDATE ON `sessions`
WHEN (SELECT `applying` FROM `sync_state` WHERE `id` = 1) = 0
BEGIN
	DELETE FROM `sync_outbox` WHERE `kind` = 'session' AND `row_id` = NEW.`id`;
	INSERT INTO `sync_outbox` (`kind`, `row_id`, `changed_at`, `deleted`)
	VALUES ('session', NEW.`id`, CAST(ROUND((julianday('now') - 2440587.5) * 86400000.0) AS INTEGER), 0);
END;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `sync_sessions_delete`;
--> statement-breakpoint
CREATE TRIGGER `sync_sessions_delete` AFTER DELETE ON `sessions`
WHEN (SELECT `applying` FROM `sync_state` WHERE `id` = 1) = 0
BEGIN
	DELETE FROM `sync_outbox` WHERE `kind` = 'session' AND `row_id` = OLD.`id`;
	INSERT INTO `sync_outbox` (`kind`, `row_id`, `changed_at`, `deleted`)
	VALUES ('session', OLD.`id`, CAST(ROUND((julianday('now') - 2440587.5) * 86400000.0) AS INTEGER), 1);
END;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `sync_solves_insert`;
--> statement-breakpoint
CREATE TRIGGER `sync_solves_insert` AFTER INSERT ON `solves`
WHEN (SELECT `applying` FROM `sync_state` WHERE `id` = 1) = 0
BEGIN
	DELETE FROM `sync_outbox` WHERE `kind` = 'solve' AND `row_id` = NEW.`id`;
	INSERT INTO `sync_outbox` (`kind`, `row_id`, `changed_at`, `deleted`)
	VALUES ('solve', NEW.`id`, CAST(ROUND((julianday('now') - 2440587.5) * 86400000.0) AS INTEGER), 0);
END;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `sync_solves_update`;
--> statement-breakpoint
CREATE TRIGGER `sync_solves_update` AFTER UPDATE ON `solves`
WHEN (SELECT `applying` FROM `sync_state` WHERE `id` = 1) = 0
BEGIN
	DELETE FROM `sync_outbox` WHERE `kind` = 'solve' AND `row_id` = NEW.`id`;
	INSERT INTO `sync_outbox` (`kind`, `row_id`, `changed_at`, `deleted`)
	VALUES ('solve', NEW.`id`, CAST(ROUND((julianday('now') - 2440587.5) * 86400000.0) AS INTEGER), 0);
END;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `sync_solves_delete`;
--> statement-breakpoint
CREATE TRIGGER `sync_solves_delete` AFTER DELETE ON `solves`
WHEN (SELECT `applying` FROM `sync_state` WHERE `id` = 1) = 0
BEGIN
	DELETE FROM `sync_outbox` WHERE `kind` = 'solve' AND `row_id` = OLD.`id`;
	INSERT INTO `sync_outbox` (`kind`, `row_id`, `changed_at`, `deleted`)
	VALUES ('solve', OLD.`id`, CAST(ROUND((julianday('now') - 2440587.5) * 86400000.0) AS INTEGER), 1);
END;
