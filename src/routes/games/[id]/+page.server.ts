import { error, fail } from '@sveltejs/kit';
import { db } from '#lib/server/db/index.js';
import { engineRefs } from '#lib/server/engine-refs.js';
import { getGame, setSide } from '#lib/server/games.js';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ params }) => {
	const game = getGame(db(), params.id);
	if (!game) error(404, 'Game not found');
	return { game, engines: await engineRefs() };
};

export const actions: Actions = {
	side: async ({ params, request }) => {
		const side = (await request.formData()).get('side');
		if (side !== 'white' && side !== 'black') return fail(400, { error: 'Pick a side.' });
		setSide(db(), params.id, side);
	}
};
