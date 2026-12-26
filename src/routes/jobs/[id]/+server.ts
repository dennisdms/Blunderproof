import { removeQueued } from '#lib/server/analyses.js';
import { db } from '#lib/server/db/index.js';
import type { RequestHandler } from './$types';

/** Removes a waiting analysis; one already running isn't affected. */
export const DELETE: RequestHandler = ({ params }) => {
	removeQueued(db(), Number(params.id));
	return new Response(null, { status: 204 });
};
