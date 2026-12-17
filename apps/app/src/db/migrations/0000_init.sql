CREATE TABLE `sessions` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`puzzle` text DEFAULT '333' NOT NULL,
	`color` text DEFAULT 'blue' NOT NULL,
	`pinned` integer DEFAULT false NOT NULL,
	`sort` integer DEFAULT 0 NOT NULL,
	`archived` integer DEFAULT false NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `solves` (
	`id` text PRIMARY KEY NOT NULL,
	`session_id` text NOT NULL,
	`time_ms` integer NOT NULL,
	`penalty` text DEFAULT 'none' NOT NULL,
	`scramble` text NOT NULL,
	`puzzle` text NOT NULL,
	`comment` text,
	`inspection_ms` integer,
	`moves_json` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`session_id`) REFERENCES `sessions`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `solves_session_created_idx` ON `solves` (`session_id`,`created_at`);