import { error, redirect } from '@sveltejs/kit';
import { replay } from '#lib/games.js';
import { hungInGame } from '#lib/hung.js';
import { db } from '#lib/server/db/index.js';
import { getGame } from '#lib/server/games.js';
import { openingOf } from '#lib/server/openings/index.js';
import { databaseOfReview, getReview } from '#lib/server/reviews.js';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = ({ params }) => {
	const review = getReview(db(), params.id);
	if (!review) error(404, 'No such review');
	if (review.status !== 'reviewed') redirect(303, `/review/${review.id}`);
	const { white, black, whiteElo, blackElo, moves } = getGame(db(), review.gameId, '')!;
	const { id, gameId, side, status, notes, evals } = review;
	return {
		game: { white, black, whiteElo, blackElo, side, moves },
		review: { id, databaseId: databaseOfReview(db(), review), gameId, status, notes },
		/** For the graph; none if the game's analysis is gone or under way again. */
		evals,
		bookPlies: openingOf(moves).bookPlies,
		/** The pieces you left hanging; unknown if the game's analysis is gone or under way again. */
		hung: evals && hungInGame(replay(moves), evals, side)
	};
};
