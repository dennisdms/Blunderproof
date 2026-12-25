import { error, redirect } from '@sveltejs/kit';
import { db } from '#lib/server/db/index.js';
import { engineRefs } from '#lib/server/engine-refs.js';
import { getGame } from '#lib/server/games.js';
import { openingOf } from '#lib/server/openings/index.js';
import {
	archive,
	getReview,
	nextInInbox,
	reviewAgain,
	reviewsOfGame
} from '#lib/server/reviews.js';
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
	const engine = (await engineRefs()).find((e) => e.id === review.engineId);
	return {
		game: { ...game, side: review.side },
		review,
		bookPlies: openingOf(game.moves).bookPlies,
		nothing,
		engine: engine ?? { id: review.engineId, name: review.engineId, missing: true },
		next: nextInInbox(db(), review.id),
		/** The game's other reviews, latest first. */
		reviews: reviewsOfGame(db(), review.gameId).filter((r) => r.id !== review.id)
	};
};

export const actions: Actions = {
	archive: ({ params }) => {
		archive(db(), params.id);
		const next = nextInInbox(db(), params.id);
		redirect(303, next ? `/review/${next}` : '/inbox');
	},
	/** Reviews the game again from the start, or goes to the review of it under way. */
	again: ({ params }) => {
		const id = reviewAgain(db(), params.id);
		if (!id) error(400, 'Nothing to review again');
		redirect(303, `/review/${id}`);
	}
};
