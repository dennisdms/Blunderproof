import { fail } from '@sveltejs/kit';
import { listAccounts, yourNames } from '#lib/server/accounts.js';
import { db } from '#lib/server/db/index.js';
import { pgnFromForm } from '#lib/server/form.js';
import { importPgn, listGames, PAGE_SIZE } from '#lib/server/games.js';
import { listPlayers } from '#lib/server/players.js';
import { site } from '#lib/server/sites/index.js';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = ({ url }) => {
	const accounts = listAccounts(db()).length;
	// Yours by default, once you've said which accounts are yours.
	const show = url.searchParams.get('show') ?? (accounts > 0 ? 'mine' : 'all');
	const player = url.searchParams.get('player')?.trim() ?? '';
	const page = Math.max(1, Number(url.searchParams.get('page')) || 1);
	const { games, total } = listGames(db(), { mine: show === 'mine', player, page });
	const sites = (['chesscom'] as const).map((id) => ({ id, ...site(id) }));
	return {
		games,
		total,
		page,
		pages: Math.ceil(total / PAGE_SIZE),
		show,
		player,
		accounts,
		players: listPlayers(db()),
		sites: sites.map(({ id, name, timeClasses }) => ({ id, name, timeClasses })),
		yours: yourNames(db())
	};
};

export const actions: Actions = {
	import: async ({ request }) => {
		const pgn = await pgnFromForm(await request.formData());
		if (!pgn) return fail(400, { error: 'Paste PGN or choose a .pgn file.' });
		const result = importPgn(db(), pgn);
		if (result.imported + result.known === 0) {
			return fail(400, { error: 'No games could be imported.', errors: result.errors });
		}
		return result;
	}
};
