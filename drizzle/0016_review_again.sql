DROP INDEX `review_game_id_unique`;--> statement-breakpoint
CREATE INDEX `review_game` ON `review` (`game_id`);