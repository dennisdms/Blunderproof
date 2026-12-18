import { error, json } from '@sveltejs/kit';
import { db } from '#lib/server/db/index.js';
import { addPlayer, MONTH, monthOf, monthsToSync } from '#lib/server/players.js';
import { isSiteId, site } from '#lib/server/sites/index.js';
import { SiteError } from '#lib/server/sites/site.js';
import type { RequestHandler } from './$types';

/**
 * Adds a player whose games to import, and answers with the months to fetch, one request each
 * (`months/[month]`), so the page can show progress and Chess.com gets one request at a time.
 */
export const POST: RequestHandler = async ({ request }) => {
	const body = (await request.json()) as Record<string, unknown>;
	const username = typeof body.username === 'string' ? body.username.trim() : '';
	const { since, until } = body;
	if (!isSiteId(body.site)) error(400, 'Pick a site.');
	if (!/^[\w-]{1,50}$/.test(username)) error(400, 'Enter a username.');
	const classes = site(body.site).timeClasses;
	const timeClasses = Array.isArray(body.timeClasses)
		? classes.filter((c) => (body.timeClasses as unknown[]).includes(c))
		: [];
	if (timeClasses.length === 0) error(400, 'Pick at least one time control.');
	if (typeof since !== 'string' || !MONTH.test(since)) error(400, 'Pick the first month.');
	const last = typeof until === 'string' && MONTH.test(until) ? until : monthOf(new Date());
	if (since > last) error(400, 'The first month is after the last one.');
	try {
		const player = await addPlayer(db(), {
			site: body.site,
			username,
			timeClasses,
			since,
			me: body.me === true
		});
		return json({ player, months: await monthsToSync(player, last) });
	} catch (e) {
		if (e instanceof SiteError) error(400, e.message);
		throw e;
	}
};
