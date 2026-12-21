import { redirect } from '@sveltejs/kit';
import { db } from '#lib/server/db/index.js';
import { puzzleStats } from '#lib/server/puzzles.js';
import {
	archive,
	INBOX_DAYS,
	listArchived,
	listInbox,
	listReviewed,
	restore
} from '#lib/server/reviews.js';
import type { GameResult, TimeClass } from '#lib/targets.js';
import type { Actions, PageServerLoad } from './$types';

const TIME_CLASSES: TimeClass[] = ['bullet', 'blitz', 'rapid', 'daily'];
const RESULTS: GameResult[] = ['won', 'lost', 'drawn'];
const VIEWS = ['inbox', 'reviewed', 'archived'] as const;

const pick = <T extends string>(value: string | null, from: readonly T[]) =>
	from.find((v) => v === value);

export const load: PageServerLoad = ({ url }) => {
	const view = pick(url.searchParams.get('view'), VIEWS) ?? 'inbox';
	const filter = {
		timeClass: pick(url.searchParams.get('time'), TIME_CLASSES),
		result: pick(url.searchParams.get('result'), RESULTS)
	};
	const stats = puzzleStats(db());
	return {
		view,
		inbox: view === 'inbox' ? listInbox(db(), filter) : [],
		reviewed: view === 'reviewed' ? listReviewed(db()) : [],
		archived: view === 'archived' ? listArchived(db()) : [],
		filter,
		timeClasses: TIME_CLASSES,
		results: RESULTS,
		days: INBOX_DAYS,
		puzzles: stats.due + stats.newToday
	};
};

export const actions: Actions = {
	archive: async ({ request }) => {
		const id = (await request.formData()).get('id');
		if (typeof id === 'string') archive(db(), id);
	},
	restore: async ({ request }) => {
		const id = (await request.formData()).get('id');
		if (typeof id === 'string') restore(db(), id);
		// Posting drops the view from the address: stay on the archived games.
		redirect(303, '/review?view=archived');
	}
};
