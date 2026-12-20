ALTER TABLE `database` ADD `auto_sync` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `database` ADD `sync_error` text;--> statement-breakpoint
ALTER TABLE `database` ADD `sync_error_at` integer;