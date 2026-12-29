import { error, json } from '@sveltejs/kit';
import { evaluateFen, legalFen } from '#lib/server/analyse.js';
import { db } from '#lib/server/db/index.js';
import type { RequestHandler } from './$types';

/**
 * What an engine makes of one position, `{ fen, engine }`, at the analysis depth: to judge a move
 * played in a review, and to answer it.
 */
export const POST: RequestHandler = async ({ request }) => {
	const body = (await request.json().catch(() => ({}))) as { fen?: unknown; engine?: unknown };
	const fen = legalFen(body.fen);
	if (!fen) error(400, 'Not a legal position');
	if (typeof body.engine !== 'string') error(400, 'No engine');
	try {
		return json(await evaluateFen(db(), fen, body.engine));
	} catch (e) {
		error(503, (e as Error).message);
	}
};
