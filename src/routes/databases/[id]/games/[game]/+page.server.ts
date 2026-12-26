import { error, fail, redirect } from '@sveltejs/kit';
import { listAnalyses } from '#lib/server/analyses.js';
import { getDatabase, hasGame } from '#lib/server/databases.js';
import { db } from '#lib/server/db/index.js';
import { engineRefs } from '#lib/server/engine-refs.js';
import { formText } from '#lib/server/form.js';
import { getGame, playerSide, setSide } from '#lib/server/games.js';
import { openingOf } from '#lib/server/openings/index.js';
import {
	deleteReview,
	getReview,
	reviewAgain,
	reviewOfGame,
	reviewsOfGame
} from '#lib/server/reviews.js';
import { getSetting } from '#lib/server/settings.js';
import { startReview } from '#lib/server/start-review.js';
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
	const reviews = reviewsOfGame(db(), game.id);
	const last = reviews.find((r) => r.status === 'reviewed');
	const done = last && getReview(db(), last.id);
	return {
		/** The ply to open at, e.g. a review's moment. */
		ply: Math.min(game.moves.length, Math.max(0, Number(url.searchParams.get('ply')) || 0)),
		/** The game's review, if it has one. */
		review: review && { id: review.id, status: review.status, engineId: review.engineId },
		/** All its reviews, latest first. */
		reviews,
		/** Whether it can be reviewed again: nothing's under way, and it has moments to go through. */
		again: review?.status === 'reviewed' && Boolean(done?.targets.length),
		/** What you made of the game, once reviewed. */
		reviewed: done && {
			notes: done.notes,
			// Moments you didn't go through say nothing of your review.
			targets: done.targets.filter((t) => t.cause)
		},
		database: { id: database.id, name: database.name },
		game,
		/** The side the database's player had, however the board is turned. */
		playerSide: playerSide(game, database.username),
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
		const { id, error: reviewError } = await startReview(db(), {
			gameId: game.id,
			databaseId: database.id,
			side: playerSide(game, database.username),
			engine: formText(await request.formData(), 'engine')
		});
		if (id) redirect(303, `/review/${id}`);
		if (reviewError) return fail(400, { reviewError });
	},
	/** Starts a new review beside the finished ones, or goes to the one under way. */
	again: ({ params }) => {
		const last = reviewsOfGame(db(), params.game).find((r) => r.status === 'reviewed');
		const id = last && reviewAgain(db(), last.id);
		if (!id) return fail(400, { reviewError: 'There’s nothing to review again.' });
		redirect(303, `/review/${id}`);
	},
	deleteReview: async ({ request }) => {
		deleteReview(db(), formText(await request.formData(), 'id'));
	},
	side: async ({ params, request }) => {
		const side = (await request.formData()).get('side');
		if (side !== 'white' && side !== 'black') return fail(400, { error: 'Pick a side.' });
		setSide(db(), params.game, side);
	}
};
