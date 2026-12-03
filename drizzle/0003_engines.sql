CREATE TABLE `engine` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`entry` text NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `engine_file` (
	`engine_id` text NOT NULL,
	`name` text NOT NULL,
	`size` integer NOT NULL,
	`data` blob NOT NULL,
	PRIMARY KEY(`engine_id`, `name`),
	FOREIGN KEY (`engine_id`) REFERENCES `engine`(`id`) ON UPDATE no action ON DELETE cascade
);
