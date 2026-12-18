-- Rebuilding `game` without `player_id` drops the old table, and migrations run in a transaction
-- where foreign keys can't be turned off, so the drop cascades. Analyses and database links are
-- kept aside and put back. `game` is rebuilt while `player` still exists, which it references.
CREATE TABLE `__keep_analysis` AS SELECT * FROM `analysis`;--> statement-breakpoint
CREATE TABLE `__keep_database_game` AS SELECT * FROM `database_game`;--> statement-breakpoint
CREATE TABLE `__new_game` (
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
INSERT INTO `__new_game`("id", "source", "key", "white", "black", "white_elo", "black_elo", "result", "time_control", "played_at", "moves", "clocks", "pgn", "side", "created_at") SELECT "id", "source", "key", "white", "black", "white_elo", "black_elo", "result", "time_control", "played_at", "moves", "clocks", "pgn", "side", "created_at" FROM `game`;--> statement-breakpoint
DROP TABLE `game`;--> statement-breakpoint
ALTER TABLE `__new_game` RENAME TO `game`;--> statement-breakpoint
CREATE UNIQUE INDEX `game_key_unique` ON `game` (`key`);--> statement-breakpoint
CREATE INDEX `game_played_at` ON `game` (`played_at`);--> statement-breakpoint
INSERT INTO `database_game` SELECT * FROM `__keep_database_game`;--> statement-breakpoint
INSERT INTO `analysis` SELECT * FROM `__keep_analysis`;--> statement-breakpoint
DROP TABLE `__keep_analysis`;--> statement-breakpoint
DROP TABLE `__keep_database_game`;--> statement-breakpoint
DROP TABLE `account`;--> statement-breakpoint
DROP TABLE `player`;
