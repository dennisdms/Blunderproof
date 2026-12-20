import { error, json } from '@sveltejs/kit';
import { getDatabase } from '#lib/server/databases.js';
import { db } from '#lib/server/db/index.js';
import { requestSync, syncStatus } from '#lib/server/syncs.js';
import type { RequestHandler } from './$types';

/** Where the database's sync is at. */
export const GET: RequestHandler = ({ params }) => {
	if (!getDatabase(db(), params.id)) error(404, 'No such database');
	return json(syncStatus(params.id));
};

/** Syncs the database on the server now, unless it's syncing already. */
export const POST: RequestHandler = ({ params }) => {
	if (!getDatabase(db(), params.id)) error(404, 'No such database');
	requestSync(db(), params.id);
	return json(syncStatus(params.id));
};
