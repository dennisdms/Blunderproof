-- Reviews aren't archived any more. Ones you wrote in become finished reviews; the rest were only
-- out of the inbox, and go.
UPDATE `review` SET `status` = 'reviewed', `reviewed_at` = coalesce(`reviewed_at`, `added_at`)
WHERE `status` = 'archived' AND (
	`notes` <> '{}'
	OR EXISTS (SELECT 1 FROM `review_target` t WHERE t.`review_id` = `review`.`id` AND t.`cause` IS NOT NULL)
);--> statement-breakpoint
DELETE FROM `review` WHERE `status` = 'archived';
