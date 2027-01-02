import { error, json } from '@sveltejs/kit';
import { legalFen } from '#lib/server/analyse.js';
import { analysisSetup } from '#lib/server/engine-refs.js';
import { scoreMoves } from '#lib/server/openings/scores.js';
import type { RequestHandler } from './$types';

/** What an engine makes of each of these moves in a position, `{ engine, fen, moves }`, by SAN. */
export const POST: RequestHandler = async ({ request }) => {
	const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
	const fen = legalFen(body.fen);
	if (!fen) error(400, 'Not a legal position');
	const { moves } = body;
	if (!Array.isArray(moves) || !moves.every((m) => typeof m === 'string')) error(400, 'No moves');
	const engine = typeof body.engine === 'string' && analysisSetup.engine(body.engine);
	if (!engine) error(404, 'No such engine');
	try {
		return json(await scoreMoves(engine, analysisSetup.options, fen, moves, request.signal));
	} catch (e) {
		error(503, (e as Error).message);
	}
};
