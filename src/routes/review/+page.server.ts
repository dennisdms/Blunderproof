import { db } from '#lib/server/db/index.js';
import { puzzleStats } from '#lib/server/puzzles.js';
import { archive, INBOX_DAYS, listInbox } from '#lib/server/reviews.js';
import type { GameResult, TimeClass } from '#lib/targets.js';
import type { Actions, PageServerLoad } from './$types';

const TIME_CLASSES: TimeClass[] = ['bullet', 'blitz', 'rapid', 'daily'];
const RESULTS: GameResult[] = ['won', 'lost', 'drawn'];

const pick = <T extends string>(value: string | null, from: T[]) => from.find((v) => v === value);

export const load: PageServerLoad = ({ url }) => {
	const filter = {
		timeClass: pick(url.searchParams.get('time'), TIME_CLASSES),
		result: pick(url.searchParams.get('result'), RESULTS)
	};
	const stats = puzzleStats(db());
	return {
		games: listInbox(db(), filter),
		filter,
		timeClasses: TIME_CLASSES,
		results: RESULTS,
		days: INBOX_DAYS,
		puzzles: stats.due + stats.newToday
	};
};

export const actions: Actions = {
	archive: async ({ request }) => {
		const id = (await request.formData()).get('game');
		if (typeof id === 'string') archive(db(), id);
	}
};
