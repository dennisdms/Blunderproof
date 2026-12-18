CREATE TABLE `account` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`site` text NOT NULL,
	`name` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `account_site_name_unique` ON `account` (`site`,`name`);--> statement-breakpoint
CREATE TABLE `game` (
	`id` text PRIMARY KEY NOT NULL,
	`source` text NOT NULL,
	`key` text NOT NULL,
	`white` text NOT NULL,
	`black` text NOT NULL,
	`white_elo` integer,
	`black_elo` integer,
	`result` text NOT NULL,
	`time_control` text,
	`played_at` integer,
	`moves` text NOT NULL,
	`clocks` text,
	`pgn` text NOT NULL,
	`side` text,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `game_key_unique` ON `game` (`key`);--> statement-breakpoint
CREATE INDEX `game_played_at` ON `game` (`played_at`);