CREATE TABLE `puzzle` (
	`id` text PRIMARY KEY NOT NULL,
	`game_id` text NOT NULL,
	`target_id` integer,
	`kind` text NOT NULL,
	`at` integer NOT NULL,
	`solution` text NOT NULL,
	`best_win` real NOT NULL,
	`engine_id` text NOT NULL,
	`due` integer NOT NULL,
	`stability` real NOT NULL,
	`difficulty` real NOT NULL,
	`scheduled_days` integer NOT NULL,
	`learning_steps` integer NOT NULL,
	`reps` integer NOT NULL,
	`lapses` integer NOT NULL,
	`state` integer NOT NULL,
	`last_review` integer,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`game_id`) REFERENCES `game`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`target_id`) REFERENCES `review_target`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE UNIQUE INDEX `puzzle_game_id_at_kind_unique` ON `puzzle` (`game_id`,`at`,`kind`);--> statement-breakpoint
CREATE TABLE `puzzle_log` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`puzzle_id` text NOT NULL,
	`rating` integer NOT NULL,
	`state` integer NOT NULL,
	`due` integer NOT NULL,
	`stability` real NOT NULL,
	`difficulty` real NOT NULL,
	`scheduled_days` integer NOT NULL,
	`learning_steps` integer NOT NULL,
	`review` integer NOT NULL,
	FOREIGN KEY (`puzzle_id`) REFERENCES `puzzle`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `puzzle_log_puzzle` ON `puzzle_log` (`puzzle_id`);--> statement-breakpoint
CREATE TABLE `review` (
	`game_id` text PRIMARY KEY NOT NULL,
	`database_id` text,
	`engine_id` text NOT NULL,
	`side` text NOT NULL,
	`status` text NOT NULL,
	`notes` text DEFAULT '{}' NOT NULL,
	`found` integer,
	`wrong_marks` integer,
	`added_at` integer NOT NULL,
	`reviewed_at` integer,
	FOREIGN KEY (`game_id`) REFERENCES `game`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`database_id`) REFERENCES `database`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `review_status` ON `review` (`status`,`added_at`);--> statement-breakpoint
CREATE TABLE `review_target` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`game_id` text NOT NULL,
	`ply` integer NOT NULL,
	`kind` text NOT NULL,
	`class` text NOT NULL,
	`loss` real NOT NULL,
	`found` text,
	`refutation` text,
	`better` text,
	`cause` text,
	`lesson` text,
	FOREIGN KEY (`game_id`) REFERENCES `review`(`game_id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `review_target_game_id_ply_unique` ON `review_target` (`game_id`,`ply`);