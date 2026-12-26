import { error, json } from '@sveltejs/kit';
import { deckStats } from '#lib/server/cards.js';
import { db } from '#lib/server/db/index.js';
import { getDeck, saveTree } from '#lib/server/decks.js';
import { validateTree } from '#lib/tree.js';
import type { RequestHandler } from './$types';

export const PUT: RequestHandler = async ({ params, request }) => {
	const deck = getDeck(db(), params.id);
	if (!deck) error(404, 'Deck not found');
	let tree;
	try {
		tree = validateTree(await request.json());
	} catch (e) {
		error(400, (e as Error).message);
	}
	saveTree(db(), params.id, tree);
	return json({ stats: deckStats(db(), deck), at: Date.now() });
};
