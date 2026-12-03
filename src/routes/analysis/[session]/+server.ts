import { error } from '@sveltejs/kit';
import { Chess } from 'chessops/chess';
import { makeFen, parseFen } from 'chessops/fen';
import { sessions } from '#lib/server/engines.js';
import type { RequestHandler } from './$types';

/** Points a running analysis at a new position: `{ fen }`. */
export const POST: RequestHandler = async ({ params, request }) => {
	const session = sessions.get(params.session);
	if (!session) error(404, 'This analysis has ended');
	const body = (await request.json().catch(() => ({}))) as { fen?: unknown };
	const setup = typeof body.fen === 'string' ? parseFen(body.fen) : undefined;
	// Only legal positions reach the engine, rewritten so nothing else rides along with them.
	if (!setup?.isOk || Chess.fromSetup(setup.value).isErr) error(400, 'Not a legal position');
	session.analyse(makeFen(setup.value));
	return new Response(null, { status: 204 });
};
