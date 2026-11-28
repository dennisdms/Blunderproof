import { error } from '@sveltejs/kit';
import { practiceQueue } from '#lib/server/cards.js';
import { db } from '#lib/server/db/index.js';
import { getDeck } from '#lib/server/decks.js';
import { lineKeys } from '#lib/lines.js';
import { nodeAt, type Path } from '#lib/tree.js';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = ({ params, url }) => {
	const deck = getDeck(db(), params.id);
	if (!deck) error(404, 'Deck not found');

	// ?from=0,1,0 limits play to the lines below that position.
	const raw = url.searchParams.get('from');
	const from: Path = raw ? raw.split(',').map(Number) : [];
	try {
		nodeAt(deck.tree, from);
	} catch {
		error(404, 'That position isn’t in the deck');
	}

	// Due and new cards on these lines; empty means nothing is due and every line is played.
	const due = practiceQueue(db(), deck, new Date(), lineKeys(deck.tree, deck.color, from));
	return {
		deck: { id: deck.id, name: deck.name, color: deck.color, tree: deck.tree },
		from,
		due: due.map((i) => i.key)
	};
};
