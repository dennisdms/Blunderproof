import { error, json } from '@sveltejs/kit';
import { getDatabase, MONTH, monthOf, monthsToSync } from '#lib/server/databases.js';
import { db } from '#lib/server/db/index.js';
import { SourceError } from '#lib/server/sources/source.js';
import type { RequestHandler } from './$types';

/**
 * Starts a sync: the months to fetch, from the last one synced up to `until` (default: now). Each
 * is then fetched with its own request (`months/[month]`).
 */
export const POST: RequestHandler = async ({ params, url }) => {
	const database = getDatabase(db(), params.id);
	if (!database) error(404, 'No such database');
	const until = url.searchParams.get('until');
	try {
		const months = await monthsToSync(
			database,
			until && MONTH.test(until) ? until : monthOf(new Date())
		);
		return json({ months });
	} catch (e) {
		if (e instanceof SourceError) error(400, e.message);
		throw e;
	}
};
