import { error, redirect } from '@sveltejs/kit';
import { db } from '#lib/server/db/index.js';
import { engineRefs } from '#lib/server/engine-refs.js';
import { getGame } from '#lib/server/games.js';
import { cancel, getReview, nextInInbox, reviewAgain, reviewsOfGame } from '#lib/server/reviews.js';
import { openingOf } from '#lib/server/openings/index.js';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ params }) => {
	const review = getReview(db(), params.id);
	if (!review) error(404, 'No such review');
	// Still waiting for its analysis: the game's page says how that's going.
	if (review.status === 'waiting') {
		redirect(
			303,
			review.databaseId ? `/databases/${review.databaseId}/games/${review.gameId}` : '/inbox'
		);
	}
	const game = getGame(db(), review.gameId, '')!;
	const nothing = review.targets.length === 0;
	return {
		game: { ...game, side: review.side },
		review: {
			id: review.id,
			databaseId: review.databaseId,
			side: review.side,
			status: review.status,
			notes: review.notes,
			/** The engine's evals, shown once you ask for them. */
			evals: review.evals
		},
		bookPlies: openingOf(game.moves).bookPlies,
		engines: await engineRefs(),
		nothing,
		next: nextInInbox(db(), review.id),
		/** The game's other reviews, latest first. */
		reviews: reviewsOfGame(db(), review.gameId).filter((r) => r.id !== review.id)
	};
};

export const actions: Actions = {
	/** Leaves the review undone, keeping nothing of it. */
	cancel: ({ params }) => {
		const before = cancel(db(), params.id);
		redirect(303, before ? `/review/${before}` : '/inbox');
	},
	/** Reviews the game again from the start, or goes to the review of it under way. */
	again: ({ params }) => {
		const id = reviewAgain(db(), params.id);
		if (!id) error(400, 'Nothing to review again');
		redirect(303, `/review/${id}`);
	}
};
