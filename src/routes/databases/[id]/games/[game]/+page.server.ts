import { error, fail } from '@sveltejs/kit';
import { listAnalyses } from '#lib/server/analyses.js';
import { getDatabase, hasGame } from '#lib/server/databases.js';
import { db } from '#lib/server/db/index.js';
import { engineRefs } from '#lib/server/engine-refs.js';
import { getGame, setSide } from '#lib/server/games.js';
import { openingOf } from '#lib/server/openings/index.js';
import { getReview } from '#lib/server/reviews.js';
import { getSetting } from '#lib/server/settings.js';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ params, url }) => {
	const database = getDatabase(db(), params.id);
	if (!database || !hasGame(db(), database.id, params.game)) error(404, 'Game not found');
	const game = getGame(db(), params.game, database.username)!;
	const engines = await engineRefs();
	const searchers = engines.filter((e) => e.kind === 'search');
	const last = getSetting(db(), 'analysisEngine');
	const review = getReview(db(), game.id);
	return {
		/** The ply to open at, e.g. a puzzle's. */
		ply: Math.min(game.moves.length, Math.max(0, Number(url.searchParams.get('ply')) || 0)),
		/** Your review of the game, once done. */
		review:
			review?.status === 'reviewed'
				? { notes: review.notes, targets: review.targets, engineId: review.engineId }
				: undefined,
		database: { id: database.id, name: database.name },
		game,
		engines,
		...openingOf(game.moves),
		analyses: listAnalyses(db(), game.id),
		searchers,
		engine: searchers.find((e) => e.id === last)?.id ?? searchers[0]?.id
	};
};

export const actions: Actions = {
	side: async ({ params, request }) => {
		const side = (await request.formData()).get('side');
		if (side !== 'white' && side !== 'black') return fail(400, { error: 'Pick a side.' });
		setSide(db(), params.game, side);
	}
};
