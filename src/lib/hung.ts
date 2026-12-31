import { Chess } from 'chessops/chess';
import { parseFen } from 'chessops/fen';
import { makeSan } from 'chessops/san';
import type { Color, Role } from 'chessops/types';
import { makeSquare, parseUci } from 'chessops/util';
import { hangingPieces, VALUE } from './motifs';
import { MIN_GAIN } from './motifs/board';
import type { PositionEval } from './review';

/*
 * The pieces a move really hung: of those hanging on the board, the ones an engine's evals say cost
 * something.
 */

/** A move hung a piece only if it made the eval worse by this much, in centipawns. */
const MIN_DROP = 100;
/** A forced mate, as centipawns. */
const MATE = 100_000;

export interface HungPiece {
	role: Role;
	/** Where it stood, e.g. `e2`. */
	square: string;
	/** The engine's capture, as SAN. */
	capture: string;
	/** The move hung it; otherwise it was hanging already, and the move left it there. */
	fresh: boolean;
}

/** An eval in centipawns from a side's view. */
function centipawns(e: PositionEval | undefined, side: Color): number | undefined {
	if (!e?.score) return undefined;
	const white = 'mate' in e.score ? (e.score.mate > 0 ? MATE : -MATE) : e.score.cp;
	return side === 'white' ? white : -white;
}

/**
 * The piece a move left hanging, given the evals before and after it: the engine's reply takes it,
 * and the move made things worse. So a sound sacrifice isn't one, nor a piece already lost whatever
 * you play. In an even trade, what the piece just captured makes up for losing it.
 */
export function hungByMove(
	before: string,
	uci: string,
	evalBefore: PositionEval | undefined,
	evalAfter: PositionEval | undefined
): HungPiece | undefined {
	const pos = Chess.fromSetup(parseFen(before).unwrap()).unwrap();
	const mover = pos.turn;
	const from = centipawns(evalBefore, mover);
	const to = centipawns(evalAfter, mover);
	if (from === undefined || to === undefined || from - to < MIN_DROP) return undefined;

	const move = parseUci(uci);
	if (!move || !('from' in move) || !pos.isLegal(move)) return undefined;
	const captured = pos.board.get(move.to);
	const gained =
		(captured && captured.color !== mover ? VALUE[captured.role] : 0) +
		(move.promotion ? VALUE[move.promotion] - VALUE.pawn : 0);
	const already = hangingPieces(pos, mover);
	pos.play(move);

	const reply = evalAfter?.pv?.[0] ? parseUci(evalAfter.pv[0]) : undefined;
	if (!reply || !pos.isLegal(reply)) return undefined;
	const piece = hangingPieces(pos, mover).find((p) => p.square === reply.to);
	if (!piece) return undefined;
	const moved = piece.square === move.to;
	if (moved && piece.loss - gained < MIN_GAIN) return undefined;
	return {
		role: piece.role,
		square: makeSquare(piece.square),
		capture: makeSan(pos, reply),
		fresh: moved || !already.some((p) => p.square === piece.square)
	};
}

export interface HungInGame extends HungPiece {
	/** The ply of the move that left it hanging, from 1. */
	ply: number;
	/** What the opponent did about it; `over` if the game ended there. */
	outcome: 'taken' | 'missed' | 'over';
}

/** The pieces a side left hanging in a game, in the order played. */
export function hungInGame(
	{ fens, ucis }: { fens: string[]; ucis: string[] },
	evals: PositionEval[],
	side: Color
): HungInGame[] {
	return ucis.flatMap((uci, i) => {
		if ((i % 2 === 0) !== (side === 'white')) return [];
		const hung = hungByMove(fens[i], uci, evals[i], evals[i + 1]);
		if (!hung) return [];
		const next = ucis[i + 1];
		const outcome = !next ? 'over' : next.slice(2, 4) === hung.square ? 'taken' : 'missed';
		return [{ ply: i + 1, ...hung, outcome }];
	});
}
