CREATE TABLE `database` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`source` text NOT NULL,
	`username` text NOT NULL,
	`time_classes` text NOT NULL,
	`since` text NOT NULL,
	`synced_through` text,
	`synced_at` integer,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `database_game` (
	`database_id` text NOT NULL,
	`game_id` text NOT NULL,
	PRIMARY KEY(`database_id`, `game_id`),
	FOREIGN KEY (`database_id`) REFERENCES `database`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`game_id`) REFERENCES `game`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `database_game_game` ON `database_game` (`game_id`);--> statement-breakpoint
-- Each player becomes a database of their games; games in no database (pasted PGN) go.
INSERT INTO `database` (`id`, `name`, `source`, `username`, `time_classes`, `since`, `synced_through`, `synced_at`, `created_at`)
	SELECT `id`, `username`, `site`, `username`, `time_classes`, `since`, `synced_through`, `synced_at`, `created_at` FROM `player`;
--> statement-breakpoint
INSERT INTO `database_game` (`database_id`, `game_id`) SELECT `player_id`, `id` FROM `game` WHERE `player_id` IS NOT NULL;
--> statement-breakpoint
DELETE FROM `game` WHERE `id` NOT IN (SELECT `game_id` FROM `database_game`);
