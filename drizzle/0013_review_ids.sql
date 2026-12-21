-- Foreign keys stay on inside the migration's transaction: the new tables point at each other
-- until they're renamed, and puzzles' links to moments are put back after the old ones go.
CREATE TABLE `__new_review` (
	`id` text PRIMARY KEY NOT NULL,
	`game_id` text NOT NULL,
	`database_id` text,
	`engine_id` text NOT NULL,
	`side` text NOT NULL,
	`status` text NOT NULL,
	`manual` integer DEFAULT false NOT NULL,
	`notes` text DEFAULT '{}' NOT NULL,
	`found` integer,
	`wrong_marks` integer,
	`added_at` integer NOT NULL,
	`reviewed_at` integer,
	FOREIGN KEY (`game_id`) REFERENCES `game`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`database_id`) REFERENCES `database`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
INSERT INTO `__new_review`("id", "game_id", "database_id", "engine_id", "side", "status", "notes", "found", "wrong_marks", "added_at", "reviewed_at") SELECT lower(hex(randomblob(16))), "game_id", "database_id", "engine_id", "side", "status", "notes", "found", "wrong_marks", "added_at", "reviewed_at" FROM `review`;--> statement-breakpoint
CREATE TABLE `__new_review_target` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`review_id` text NOT NULL,
	`ply` integer NOT NULL,
	`kind` text NOT NULL,
	`class` text NOT NULL,
	`loss` real NOT NULL,
	`found` text,
	`refutation` text,
	`better` text,
	`cause` text,
	`lesson` text,
	FOREIGN KEY (`review_id`) REFERENCES `__new_review`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
INSERT INTO `__new_review_target`("id", "review_id", "ply", "kind", "class", "loss", "found", "refutation", "better", "cause", "lesson") SELECT t."id", r."id", t."ply", t."kind", t."class", t."loss", t."found", t."refutation", t."better", t."cause", t."lesson" FROM `review_target` t JOIN `__new_review` r ON r."game_id" = t."game_id";--> statement-breakpoint
CREATE TEMP TABLE `__puzzle_target` AS SELECT "id", "target_id" FROM `puzzle` WHERE "target_id" IS NOT NULL;--> statement-breakpoint
DROP TABLE `review_target`;--> statement-breakpoint
DROP TABLE `review`;--> statement-breakpoint
ALTER TABLE `__new_review` RENAME TO `review`;--> statement-breakpoint
ALTER TABLE `__new_review_target` RENAME TO `review_target`;--> statement-breakpoint
UPDATE `puzzle` SET "target_id" = (SELECT p."target_id" FROM `__puzzle_target` p WHERE p."id" = `puzzle`."id") WHERE "id" IN (SELECT "id" FROM `__puzzle_target`);--> statement-breakpoint
DROP TABLE `__puzzle_target`;--> statement-breakpoint
CREATE UNIQUE INDEX `review_target_review_id_ply_unique` ON `review_target` (`review_id`,`ply`);--> statement-breakpoint
CREATE UNIQUE INDEX `review_game_id_unique` ON `review` (`game_id`);--> statement-breakpoint
CREATE INDEX `review_status` ON `review` (`status`,`added_at`);--> statement-breakpoint
ALTER TABLE `database` ADD `auto_review` integer DEFAULT false NOT NULL;--> statement-breakpoint
-- Databases that analysed new games put them in Review; they keep doing so.
UPDATE `database` SET `auto_review` = `auto_analyze`;
