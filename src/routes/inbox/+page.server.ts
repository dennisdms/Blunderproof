import { redirect } from '@sveltejs/kit';
import { filterFrom, type GameFilter } from '#lib/game-filter.js';
import { withBoards } from '#lib/server/database-stats.js';
import { db } from '#lib/server/db/index.js';
import { getDeck, passDeck } from '#lib/server/decks.js';
import { listInboxItems } from '#lib/server/inbox.js';
import { INBOX_DAYS, pass } from '#lib/server/reviews.js';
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
	// Finished reviews have a page of their own now.
	if (url.searchParams.get('view') === 'reviewed') redirect(308, '/reviews');
	const filter = filterFrom(url.searchParams);
	return {
		inbox: waiting(filter),
		filter,
		days: INBOX_DAYS
	};
};

export const actions: Actions = {
	pass: async ({ request }) => {
		const id = (await request.formData()).get('id');
		if (typeof id === 'string') pass(db(), id);
	},
	passDeck: async ({ request }) => {
		const id = (await request.formData()).get('id');
		if (typeof id === 'string') passDeck(db(), id);
	}
};
