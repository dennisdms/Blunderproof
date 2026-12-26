import { redirect } from '@sveltejs/kit';
import { finalPositions } from '#lib/server/database-stats.js';
import { db } from '#lib/server/db/index.js';
import { getDeck } from '#lib/server/decks.js';
import { listInboxItems } from '#lib/server/inbox.js';
import {
	archive,
	INBOX_DAYS,
	listArchived,
	listReviewed,
	restore,
	type InboxFilter
} from '#lib/server/reviews.js';
import type { GameResult, TimeClass } from '#lib/targets.js';
import { openingFen } from '#lib/tree.js';
import type { Actions, PageServerLoad } from './$types';

const TIME_CLASSES: TimeClass[] = ['bullet', 'blitz', 'rapid', 'daily'];
const RESULTS: GameResult[] = ['won', 'lost', 'drawn'];
const VIEWS = ['inbox', 'reviewed', 'archived'] as const;

const pick = <T extends string>(value: string | null, from: readonly T[]) =>
	from.find((v) => v === value);

/** Games with a picture of how each ended up. */
function withBoards<T extends { gameId: string }>(games: T[]) {
	const boards = finalPositions(
		db(),
		games.map((g) => g.gameId)
	);
	return games.map((g) => ({ ...g, ...boards.get(g.gameId)! }));
}

/** What's waiting, each with its picture: a deck's opening, or how a game ended up. */
const waiting = (filter: InboxFilter) =>
	listInboxItems(db(), filter).map((item) =>
		item.kind === 'deck'
			? { ...item, picture: openingFen(getDeck(db(), item.deck.id)!.tree) }
			: { ...item, game: withBoards([item.game])[0] }
	);

export const load: PageServerLoad = ({ url }) => {
	const view = pick(url.searchParams.get('view'), VIEWS) ?? 'inbox';
	const filter = {
		timeClass: pick(url.searchParams.get('time'), TIME_CLASSES),
		result: pick(url.searchParams.get('result'), RESULTS)
	};
	return {
		view,
		inbox: view === 'inbox' ? waiting(filter) : [],
		reviewed: view === 'reviewed' ? withBoards(listReviewed(db())) : [],
		archived: view === 'archived' ? withBoards(listArchived(db())) : [],
		filter,
		timeClasses: TIME_CLASSES,
		results: RESULTS,
		days: INBOX_DAYS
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
		redirect(303, '/inbox?view=archived');
	}
};
