import { error, fail, redirect } from '@sveltejs/kit';
import { db } from '#lib/server/db/index.js';
import { deleteDeck, getDeck, renameDeck, saveTree } from '#lib/server/decks.js';
import { formText, pgnFromForm } from '#lib/server/form.js';
import { merge, treeFromPgn } from '#lib/tree.js';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = ({ params }) => {
	const deck = getDeck(db(), params.id);
	if (!deck) error(404, 'Deck not found');
	return { deck };
};

export const actions: Actions = {
	rename: async ({ params, request }) => {
		const name = formText(await request.formData(), 'name');
		if (!name) return fail(400, { renameError: 'Name can’t be empty.' });
		renameDeck(db(), params.id, name);
	},
	delete: ({ params }) => {
		deleteDeck(db(), params.id);
		redirect(303, '/decks');
	},
	import: async ({ params, request }) => {
		const deck = getDeck(db(), params.id);
		if (!deck) error(404, 'Deck not found');
		const pgn = await pgnFromForm(await request.formData());
		if (!pgn) return fail(400, { importErrors: ['Paste PGN or choose a file.'] });
		const { tree, games, errors } = treeFromPgn(pgn);
		if (games > 0) saveTree(db(), deck.id, merge(deck.tree, tree));
		return { imported: games, importErrors: errors };
	}
};
