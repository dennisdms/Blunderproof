import { redirect } from '@sveltejs/kit';
import { filterFrom, type GameFilter } from '#lib/game-filter.js';
import { withBoards } from '#lib/server/database-stats.js';
import { db } from '#lib/server/db/index.js';
import { getDeck } from '#lib/server/decks.js';
import { listInboxItems } from '#lib/server/inbox.js';
import { archive, INBOX_DAYS, listArchived, restore } from '#lib/server/reviews.js';
import { openingFen } from '#lib/tree.js';
import type { Actions, PageServerLoad } from './$types';

/** What's waiting, each with its picture: a deck's opening, or how a game ended up. */
const waiting = (filter: GameFilter) =>
	listInboxItems(db(), filter).map((item) =>
		item.kind === 'deck'
			? { ...item, picture: openingFen(getDeck(db(), item.deck.id)!.tree) }
			: { ...item, game: withBoards(db(), [item.game])[0] }
	);

export const load: PageServerLoad = ({ url }) => {
	const asked = url.searchParams.get('view');
	// Finished reviews have a page of their own now.
	if (asked === 'reviewed') redirect(308, '/reviews');
	const view = asked === 'archived' ? 'archived' : 'inbox';
	const filter = filterFrom(url.searchParams);
	return {
		view,
		inbox: view === 'inbox' ? waiting(filter) : [],
		archived: view === 'archived' ? withBoards(db(), listArchived(db())) : [],
		filter,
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
