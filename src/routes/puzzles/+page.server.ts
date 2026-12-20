import { db } from '#lib/server/db/index.js';
import { puzzleQueue, puzzleStats } from '#lib/server/puzzles.js';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = () => ({
	queue: puzzleQueue(db()),
	stats: puzzleStats(db())
});
