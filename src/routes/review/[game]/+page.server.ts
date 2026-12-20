import { error, redirect } from '@sveltejs/kit';
import { db } from '#lib/server/db/index.js';
import { engineRefs } from '#lib/server/engine-refs.js';
import { getGame } from '#lib/server/games.js';
import { openingOf } from '#lib/server/openings/index.js';
import { archive, finish, getReview, nextInInbox } from '#lib/server/reviews.js';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ params }) => {
	const review = getReview(db(), params.game);
	if (!review) error(404, 'This game isn’t in Review');
	const game = getGame(db(), params.game, '')!;
	// A game with nothing critical in it is done as soon as it's opened.
	const nothing = review.targets.length === 0;
	if (nothing && review.status === 'inbox') finish(db(), review.gameId);
	const engine = (await engineRefs()).find((e) => e.id === review.engineId);
	return {
		game: { ...game, side: review.side },
		review,
		bookPlies: openingOf(game.moves).bookPlies,
		nothing,
		engine: engine ?? { id: review.engineId, name: review.engineId, missing: true },
		next: nextInInbox(db(), review.gameId)
	};
};

export const actions: Actions = {
	archive: ({ params }) => {
		archive(db(), params.game);
		const next = nextInInbox(db(), params.game);
		redirect(303, next ? `/review/${next}` : '/review');
	}
};
