import { cancelAnalysis } from '#lib/server/analyses.js';
import { db } from '#lib/server/db/index.js';
import type { RequestHandler } from './$types';

/** Stops the game's analysis with this engine and forgets it. */
export const DELETE: RequestHandler = ({ params }) => {
	cancelAnalysis(db(), params.id, params.engine);
	return new Response(null, { status: 204 });
};
