import { error, fail, redirect } from '@sveltejs/kit';
import { db } from '#lib/server/db/index.js';
import { deckStats } from '#lib/server/cards.js';
import { deleteDeck, getDeck, renameDeck, saveTree, setNewPerDay } from '#lib/server/decks.js';
import { ENGINE_CATALOG, ENGINES_DIR } from '$app/env/private';
import { loadCatalog } from '#lib/server/catalog.js';
import { findEngines, probeEngine } from '#lib/server/engines.js';
import { formText, pgnFromForm } from '#lib/server/form.js';
import { merge, treeFromPgn } from '#lib/tree.js';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ params }) => {
	const deck = getDeck(db(), params.id);
	if (!deck) error(404, 'Deck not found');
	// Engines that start, by the name the catalog gives them.
	const catalog = loadCatalog(ENGINE_CATALOG);
	const engines = (
		await Promise.all(
			findEngines(ENGINES_DIR).map(async (e) =>
				'name' in (await probeEngine(e))
					? [
							{
								id: e.id,
								name: catalog.presets.find((p) => p.id === e.id)?.name ?? e.name,
								kind: e.kind,
								ratings: e.ratings
							}
						]
					: []
			)
		)
	).flat();
	return { deck, stats: deckStats(db(), deck), engines };
};

export const actions: Actions = {
	rename: async ({ params, request }) => {
		const name = formText(await request.formData(), 'name');
		if (!name) return fail(400, { renameError: 'Name can’t be empty.' });
		renameDeck(db(), params.id, name);
	},
	settings: async ({ params, request }) => {
		const newPerDay = Number(formText(await request.formData(), 'newPerDay'));
		if (!Number.isInteger(newPerDay) || newPerDay < 0 || newPerDay > 999) {
			return fail(400, {
				settingsError: 'New cards per day must be a whole number from 0 to 999.'
			});
		}
		setNewPerDay(db(), params.id, newPerDay);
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
