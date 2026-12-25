import { error, fail, redirect } from '@sveltejs/kit';
import { listAnalyses, prepareReviews, startAnalysis } from '#lib/server/analyses.js';
import { getDatabase, hasGame } from '#lib/server/databases.js';
import { db } from '#lib/server/db/index.js';
import { analysisSetup, engineRefs } from '#lib/server/engine-refs.js';
import { formText } from '#lib/server/form.js';
import { getGame, setSide } from '#lib/server/games.js';
import { openingOf } from '#lib/server/openings/index.js';
import { getReview, requestReview, reviewOfGame, reviewsOfGame } from '#lib/server/reviews.js';
import { getSetting } from '#lib/server/settings.js';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ params, url }) => {
	const database = getDatabase(db(), params.id);
	if (!database || !hasGame(db(), database.id, params.game)) error(404, 'Game not found');
	const game = getGame(db(), params.game, database.username)!;
	const engines = await engineRefs();
	const searchers = engines.filter((e) => e.kind === 'search');
	const engineSetting = getSetting(db(), 'analysisEngine');
	const review = reviewOfGame(db(), game.id);
	// The latest finished review, even while the game's being reviewed again.
	const last = reviewsOfGame(db(), game.id).find((r) => r.status === 'reviewed');
	const done = last && getReview(db(), last.id);
	return {
		/** The ply to open at, e.g. a review's moment. */
		ply: Math.min(game.moves.length, Math.max(0, Number(url.searchParams.get('ply')) || 0)),
		/** The game's review, if it has one. */
		review: review && { id: review.id, status: review.status, engineId: review.engineId },
		/** What you made of the game, once reviewed. */
		reviewed: done && { notes: done.notes, targets: done.targets },
		database: { id: database.id, name: database.name },
		game,
		engines,
		...openingOf(game.moves),
		analyses: listAnalyses(db(), game.id),
		searchers,
		engine: searchers.find((e) => e.id === engineSetting)?.id ?? searchers[0]?.id
	};
};

export const actions: Actions = {
	/**
	 * Reviews the game: with an analysis it has, else once one with the engine picked is done.
	 * A game with a review goes to it.
	 */
	review: async ({ params, request }) => {
		const database = getDatabase(db(), params.id);
		if (!database || !hasGame(db(), database.id, params.game)) error(404, 'Game not found');
		const game = getGame(db(), params.game, database.username)!;
		const analyses = listAnalyses(db(), game.id);
		const picked = formText(await request.formData(), 'engine');
		const engines = (await engineRefs()).filter((e) => e.kind === 'search');
		const done =
			analyses.find((a) => a.engineId === picked && a.status === 'done') ??
			analyses.find((a) => a.status === 'done');
		const engineId = reviewOfGame(db(), game.id)?.engineId ?? done?.engineId ?? picked;
		const r = requestReview(db(), {
			gameId: game.id,
			databaseId: database.id,
			engineId,
			side: game.side,
			manual: true
		});
		if (r.status !== 'waiting') redirect(303, `/review/${r.id}`);
		// Waiting: with the analysis done, its lines are worked out next; else the analysis comes first.
		const mine = analyses.find((a) => a.engineId === r.engineId);
		if (mine?.status === 'done') return prepareReviews(db(), analysisSetup);
		if (mine?.status === 'queued' || mine?.status === 'running') return;
		const engine = engines.find((e) => e.id === r.engineId);
		if (!engine) return fail(400, { reviewError: 'Install an engine to analyse the game first.' });
		startAnalysis(db(), analysisSetup, game.id, engine, getSetting(db(), 'analysisDepth'));
	},
	side: async ({ params, request }) => {
		const side = (await request.formData()).get('side');
		if (side !== 'white' && side !== 'black') return fail(400, { error: 'Pick a side.' });
		setSide(db(), params.game, side);
	}
};
