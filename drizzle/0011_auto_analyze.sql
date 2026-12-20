ALTER TABLE `analysis` ADD `manual` integer DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE `analysis` ADD `database_id` text REFERENCES database(id) ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE `analysis` ADD `accuracy_white` real;--> statement-breakpoint
ALTER TABLE `analysis` ADD `accuracy_black` real;--> statement-breakpoint
ALTER TABLE `database` ADD `auto_analyze` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `database` ADD `analysis_engine` text;