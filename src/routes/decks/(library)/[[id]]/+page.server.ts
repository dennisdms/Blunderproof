import { error, fail, redirect } from '@sveltejs/kit';
import { db } from '#lib/server/db/index.js';
import { deckStats } from '#lib/server/cards.js';
import {
	deleteDeck,
	firstDeck,
	getDeck,
	renameDeck,
	saveTree,
	setNewPerDay
} from '#lib/server/decks.js';
import { engineRefs } from '#lib/server/engine-refs.js';
import { formText, pgnFromForm } from '#lib/server/form.js';
import { merge, treeFromPgn } from '#lib/tree.js';
import type { Actions, PageServerLoad } from './$types';

/** The deck asked for, or without one the first: `/decks` opens on it. */
export const load: PageServerLoad = async ({ params }) => {
	const engines = await engineRefs();
	const at = Date.now();
	const deck = params.id ? getDeck(db(), params.id) : firstDeck(db());
	if (params.id && !deck) error(404, 'Deck not found');
	return {
		deck,
		stats: deck && deckStats(db(), deck),
		/** When the deck was read, so the editor can tell a copy older than its own edits. */
		at,
		engines
	};
};

/** The deck a form is about. The form says, as `/decks` doesn't and its first deck can change. */
const deckId = (data: FormData) => formText(data, 'deck');

export const actions: Actions = {
	rename: async ({ request }) => {
		const data = await request.formData();
		const name = formText(data, 'name');
		if (!name) return fail(400, { renameError: 'Name can’t be empty.' });
		renameDeck(db(), deckId(data), name);
		// The list is by name, so on `/decks` another deck could now be first.
		redirect(303, `/decks/${deckId(data)}`);
	},
	settings: async ({ request }) => {
		const data = await request.formData();
		const newPerDay = Number(formText(data, 'newPerDay'));
		if (!Number.isInteger(newPerDay) || newPerDay < 0 || newPerDay > 999) {
			return fail(400, {
				settingsError: 'New cards per day must be a whole number from 0 to 999.'
			});
		}
		setNewPerDay(db(), deckId(data), newPerDay);
	},
	delete: async ({ request }) => {
		deleteDeck(db(), deckId(await request.formData()));
		redirect(303, '/decks');
	},
	import: async ({ request }) => {
		const data = await request.formData();
		const deck = getDeck(db(), deckId(data));
		if (!deck) error(404, 'Deck not found');
		const pgn = await pgnFromForm(data);
		if (!pgn) return fail(400, { importErrors: ['Paste PGN or choose a file.'] });
		const { tree, games, errors } = treeFromPgn(pgn);
		if (games > 0) saveTree(db(), deck.id, merge(deck.tree, tree));
		return { imported: games, importErrors: errors };
	}
};
