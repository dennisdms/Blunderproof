import { Chess } from 'chessops/chess';
import { makeFen } from 'chessops/fen';
import type { Move } from 'chessops/types';
import { makeUci } from 'chessops/util';
import { whiteWin, type PositionEval } from './review';
import { acceptable } from './targets';

/*
 * Judging a move you play in a review or a puzzle with an engine on the server.
 */

/** What the engine makes of a position. */
export async function evaluate(engine: string, pos: Chess): Promise<PositionEval> {
	const res = await fetch('/evaluate', {
		method: 'POST',
		headers: { 'content-type': 'application/json' },
		body: JSON.stringify({ fen: makeFen(pos.toSetup()), engine })
	});
	if (!res.ok) {
		const { message } = (await res.json().catch(() => ({}))) as { message?: string };
		throw new Error(message ?? 'The engine couldn’t check the move.');
	}
	return (await res.json()) as PositionEval;
}

/**
 * Whether `move` is good enough in `pos`, where the engine's eval is `best`: it's the engine's
 * move, or gives away less than the tolerance. Also gives the eval after it, when it was needed.
 */
export async function judgeMove(
	engine: string,
	pos: Chess,
	best: PositionEval,
	move: Move
): Promise<{ ok: boolean; after?: PositionEval }> {
	if (best.pv?.[0] === makeUci(move)) return { ok: true };
	const next = pos.clone();
	next.play(move);
	const after = await evaluate(engine, next);
	const before = whiteWin(best);
	const then = whiteWin(after);
	if (before === undefined || then === undefined) return { ok: false, after };
	return { ok: acceptable(before, then, pos.turn), after };
}
