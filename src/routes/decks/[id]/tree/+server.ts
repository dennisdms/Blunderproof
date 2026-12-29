import { error, json } from '@sveltejs/kit';
import { deckStats } from '#lib/server/cards.js';
import { db } from '#lib/server/db/index.js';
import { getDeck, saveTree } from '#lib/server/decks.js';
import { validateTree } from '#lib/tree.js';
import type { RequestHandler } from './$types';

/**
 * Saves the deck's moves, `{ tree, version }`, changed from that version. If the deck changed
 * since, it answers 409 with the deck as it is now.
 */
export const PUT: RequestHandler = async ({ params, request }) => {
	const body = (await request.json().catch(() => null)) as {
		tree?: unknown;
		version?: unknown;
	} | null;
	if (!Number.isInteger(body?.version)) error(400, 'No version');
	let tree;
	try {
		tree = validateTree(body!.tree);
	} catch (e) {
		error(400, (e as Error).message);
	}
	const version = saveTree(db(), params.id, tree, body!.version as number);
	const deck = getDeck(db(), params.id);
	if (!deck) error(404, 'Deck not found');
	const stats = deckStats(db(), deck);
	if (version === undefined)
		return json({ stats, tree: deck.tree, version: deck.version }, { status: 409 });
	return json({ stats, version });
};
