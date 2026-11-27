import { fail, redirect } from '@sveltejs/kit';
import { db } from '#lib/server/db/index.js';
import { createDeck, isColor, listDecks } from '#lib/server/decks.js';
import { formText, pgnFromForm } from '#lib/server/form.js';
import { treeFromPgn } from '#lib/tree.js';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = () => ({ decks: listDecks(db()) });

export const actions: Actions = {
	create: async ({ request }) => {
		const data = await request.formData();
		const name = formText(data, 'name');
		const color = data.get('color');
		if (!name) return fail(400, { error: 'Give the deck a name.' });
		if (!isColor(color)) return fail(400, { error: 'Pick a color.' });

		const pgn = await pgnFromForm(data);
		if (!pgn) redirect(303, `/decks/${createDeck(db(), name, color).id}`);

		const { tree, games, errors } = treeFromPgn(pgn);
		if (games === 0) return fail(400, { error: 'No games could be imported.', errors });
		const created = createDeck(db(), name, color, tree);
		if (errors.length === 0) redirect(303, `/decks/${created.id}`);
		return { created: { id: created.id, name, games }, errors };
	}
};
