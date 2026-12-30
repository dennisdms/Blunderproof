import { error, redirect } from '@sveltejs/kit';
import { db } from '#lib/server/db/index.js';
import { getGame } from '#lib/server/games.js';
import { databaseOfReview, getReview } from '#lib/server/reviews.js';
import { resultFor } from '#lib/targets.js';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = ({ params }) => {
	const review = getReview(db(), params.id);
	if (!review) error(404, 'No such review');
	if (review.status !== 'reviewed') redirect(303, `/review/${review.id}`);
	const { white, black, whiteElo, blackElo, result, timeControl, moves } = getGame(
		db(),
		review.gameId,
		''
	)!;
	const { id, side, status, notes, reviewedAt } = review;
	return {
		game: { white, black, whiteElo, blackElo, side, timeControl, moves },
		result: resultFor(result, side),
		review: { id, databaseId: databaseOfReview(db(), review), status, notes, reviewedAt }
	};
};
