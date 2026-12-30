import { Chess } from 'chessops/chess';
import { parseFen } from 'chessops/fen';
import { makeSan } from 'chessops/san';
import type { Color, NormalMove, Role, Square } from 'chessops/types';
import { makeSquare, opposite, parseUci, squareRank } from 'chessops/util';
import type { PositionEval } from './review';

/*
 * Pieces left hanging. From the board alone: which pieces the other side can win by capturing on
 * their square. With an engine's evals: which of those a move really hung.
 */

/** What each piece is worth, in pawns. The king is only ever the last to capture. */
export const VALUE: Record<Role, number> = {
	pawn: 1,
	knight: 3,
	bishop: 3,
	rook: 5,
	queen: 9,
	king: 0
};

/** A piece hangs if taking it wins at least this much: no pawns, no bishop for a knight. */
const MIN_LOSS = 2;
/** A move hung a piece only if it made the eval worse by this much, in centipawns. */
const MIN_DROP = 100;
/** A forced mate, as centipawns. */
const MATE = 100_000;

export interface HangingPiece {
	square: Square;
	role: Role;
	/** What its side loses if it's taken, in pawns, after the best recaptures. */
	loss: number;
}

/** The cheapest legal capture on a square by the side to move. */
function cheapestCapture(pos: Chess, to: Square): NormalMove | undefined {
	const ctx = pos.ctx();
	const cost = (from: Square) => {
		const { role } = pos.board.get(from)!;
		return role === 'king' ? Infinity : VALUE[role];
	};
	const [from] = [...pos.board[pos.turn]]
		.filter((from) => pos.dests(from, ctx).has(to))
		.sort((a, b) => cost(a) - cost(b));
	if (from === undefined) return undefined;
	const promotes = pos.board.get(from)!.role === 'pawn' && [0, 7].includes(squareRank(to));
	return { from, to, promotion: promotes ? 'queen' : undefined };
}

/**
 * What the side to move wins by capturing on a square, in pawns: both sides keep taking back with
 * their cheapest piece, and either can stop. Only legal captures count, so pinned pieces neither
 * attack nor defend.
 */
export function exchange(pos: Chess, square: Square): number {
	const target = pos.board.get(square);
	if (!target || target.color === pos.turn) return 0;
	const move = cheapestCapture(pos, square);
	if (!move) return 0;
	const next = pos.clone();
	next.play(move);
	const promoted = move.promotion ? VALUE.queen - VALUE.pawn : 0;
	return Math.max(0, VALUE[target.role] + promoted - exchange(next, square));
}

/**
 * A side's pieces that can be won where they stand, whoever's turn it is. It looks at one square at
 * a time: taking one may still be a bad idea for what happens elsewhere on the board.
 */
export function hangingPieces(pos: Chess, color: Color): HangingPiece[] {
	const theirs = pos.clone();
	if (theirs.turn === color) {
		theirs.turn = opposite(color);
		theirs.epSquare = undefined;
	}
	return [...theirs.board[color]].flatMap((square) => {
		const { role } = theirs.board.get(square)!;
		if (role === 'king') return [];
		const loss = exchange(theirs, square);
		return loss >= MIN_LOSS ? [{ square, role, loss }] : [];
	});
}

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
	if (moved && piece.loss - gained < MIN_LOSS) return undefined;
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
