import { error, json } from '@sveltejs/kit';
import { getDatabase, MONTH, syncMonth } from '#lib/server/databases.js';
import { db } from '#lib/server/db/index.js';
import { SourceError } from '#lib/server/sources/source.js';
import type { RequestHandler } from './$types';

/** Imports a month of the database's games. */
export const POST: RequestHandler = async ({ params }) => {
	const database = getDatabase(db(), params.id);
	if (!database) error(404, 'No such database');
	if (!MONTH.test(params.month)) error(400, 'Months look like 2024-03.');
	try {
		return json(await syncMonth(db(), database, params.month));
	} catch (e) {
		if (e instanceof SourceError) error(400, e.message);
		throw e;
	}
};
