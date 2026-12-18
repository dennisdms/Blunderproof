import { error, json } from '@sveltejs/kit';
import { db } from '#lib/server/db/index.js';
import { getPlayer, monthOf, monthsToSync, removePlayer } from '#lib/server/players.js';
import { SiteError } from '#lib/server/sites/site.js';
import type { RequestHandler } from './$types';

/** Starts a sync: the months to fetch, from the last one synced up to now. */
export const POST: RequestHandler = async ({ params }) => {
	const player = getPlayer(db(), params.id);
	if (!player) error(404, 'No such player');
	try {
		return json({ months: await monthsToSync(player, monthOf(new Date())) });
	} catch (e) {
		if (e instanceof SiteError) error(400, e.message);
		throw e;
	}
};

/** Stops importing a player's games; the games stay. */
export const DELETE: RequestHandler = ({ params }) => {
	removePlayer(db(), params.id);
	return new Response(null, { status: 204 });
};
