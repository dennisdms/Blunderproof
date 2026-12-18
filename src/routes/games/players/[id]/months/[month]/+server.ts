import { error, json } from '@sveltejs/kit';
import { db } from '#lib/server/db/index.js';
import { getPlayer, MONTH, syncMonth } from '#lib/server/players.js';
import { SiteError } from '#lib/server/sites/site.js';
import type { RequestHandler } from './$types';

/** Imports a month of the player's games. */
export const POST: RequestHandler = async ({ params }) => {
	const player = getPlayer(db(), params.id);
	if (!player) error(404, 'No such player');
	if (!MONTH.test(params.month)) error(400, 'Months look like 2024-03.');
	try {
		return json(await syncMonth(db(), player, params.month));
	} catch (e) {
		if (e instanceof SiteError) error(400, e.message);
		throw e;
	}
};
