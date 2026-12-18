CREATE TABLE `player` (
	`id` text PRIMARY KEY NOT NULL,
	`site` text NOT NULL,
	`username` text NOT NULL,
	`time_classes` text NOT NULL,
	`since` text NOT NULL,
	`synced_through` text,
	`synced_at` integer,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `player_site_username_unique` ON `player` (`site`,`username`);--> statement-breakpoint
ALTER TABLE `game` ADD `player_id` text REFERENCES player(id) ON DELETE SET NULL;