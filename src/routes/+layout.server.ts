import { queuedCount } from '#lib/server/analyses.js';
import { db } from '#lib/server/db/index.js';
import { puzzleStats } from '#lib/server/puzzles.js';
import { inboxCount } from '#lib/server/reviews.js';
import type { LayoutServerLoad } from './$types';

/** How many analyses are running or waiting, games to review, and puzzles to do, for the icons. */
export const load: LayoutServerLoad = () => {
	const puzzles = puzzleStats(db());
	return {
		queued: queuedCount(),
		inbox: inboxCount(db()),
		puzzles: puzzles.due + puzzles.newToday
	};
};
