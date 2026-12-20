import { error, json } from '@sveltejs/kit';
import { Chess } from 'chessops/chess';
import { makeFen, parseFen } from 'chessops/fen';
import { evaluate } from '#lib/server/analyses.js';
import { db } from '#lib/server/db/index.js';
import { analysisSetup } from '#lib/server/engine-refs.js';
import { getSetting } from '#lib/server/settings.js';
import type { RequestHandler } from './$types';

/**
 * What an engine makes of one position, `{ fen, engine }`, at the analysis depth: to judge a move
 * played in a review or a puzzle, and to answer it.
 */
export const POST: RequestHandler = async ({ request }) => {
	const body = (await request.json().catch(() => ({}))) as { fen?: unknown; engine?: unknown };
	const setup = typeof body.fen === 'string' ? parseFen(body.fen) : undefined;
	if (!setup?.isOk || Chess.fromSetup(setup.value).isErr) error(400, 'Not a legal position');
	if (typeof body.engine !== 'string') error(400, 'No engine');
	try {
		return json(
			await evaluate(
				analysisSetup,
				body.engine,
				makeFen(setup.value),
				getSetting(db(), 'analysisDepth')
			)
		);
	} catch (e) {
		error(503, (e as Error).message);
	}
};
