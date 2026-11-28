import { error } from '@sveltejs/kit';
import { deckStats, practiceQueue } from '#lib/server/cards.js';
import { db } from '#lib/server/db/index.js';
import { getDeck } from '#lib/server/decks.js';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = ({ params }) => {
	const deck = getDeck(db(), params.id);
	if (!deck) error(404, 'Deck not found');
	return {
		deck: { id: deck.id, name: deck.name, color: deck.color, tree: deck.tree },
		queue: practiceQueue(db(), deck),
		stats: deckStats(db(), deck)
	};
};
