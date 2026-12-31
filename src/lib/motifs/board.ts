import { attacks, ray } from 'chessops/attacks';
import type { Chess } from 'chessops/chess';
import { SquareSet } from 'chessops/squareSet';
import type { Color, NormalMove, Role, Square } from 'chessops/types';
import { opposite, squareRank } from 'chessops/util';

/* What the motif detectors share: what pieces are worth, and what can be won on a square. */

/** What each piece is worth, in pawns. The king is only ever the last to capture. */
export const VALUE: Record<Role, number> = {
	pawn: 1,
	knight: 3,
	bishop: 3,
	rook: 5,
	queen: 9,
	king: 0
};

/** A piece counts as won if taking it gains at least this much: no pawns, no bishop for a knight. */
export const MIN_GAIN = 2;

/** Orders squares by what the pieces on them are worth, the cheapest first and the king last. */
export function byRank(pos: Chess, a: Square, b: Square): number {
	const worth = (sq: Square) => {
		const { role } = pos.board.get(sq)!;
		return role === 'king' ? 100 : VALUE[role];
	};
	return worth(a) - worth(b);
}

/** The legal capture on a square by the side to move: the cheapest, or the one from `from`. */
function captureOn(
	pos: Chess,
	to: Square,
	standing: SquareSet,
	from?: Square
): NormalMove | undefined {
	const ctx = pos.ctx();
	ctx.checkers = ctx.checkers.diff(standing);
	const [best] = [...pos.board[pos.turn]]
		.filter((sq) => (from === undefined || sq === from) && pos.dests(sq, ctx).has(to))
		.sort((a, b) => byRank(pos, a, b));
	if (best === undefined) return undefined;
	const promotes = pos.board.get(best)!.role === 'pawn' && [0, 7].includes(squareRank(to));
	return { from: best, to, promotion: promotes ? 'queen' : undefined };
}

function exchange(pos: Chess, square: Square, standing: SquareSet, from?: Square): number {
	const target = pos.board.get(square);
	if (!target || target.color === pos.turn) return 0;
	const move = captureOn(pos, square, standing, from);
	if (!move) return 0;
	const next = pos.clone();
	next.play(move);
	const promoted = move.promotion ? VALUE.queen - VALUE.pawn : 0;
	return Math.max(0, VALUE[target.role] + promoted - exchange(next, square, standing));
}

/**
 * What a side wins by capturing on a square, in pawns, as if it were its turn: both sides keep
 * taking back with their cheapest piece, and either can stop. Only legal captures count, so pinned
 * pieces neither attack nor defend. With `from`, the piece there captures first.
 *
 * It looks at one square at a time: the capture may still be a bad idea for what happens elsewhere.
 */
export function gainOn(pos: Chess, by: Color, square: Square, from?: Square): number {
	if (pos.turn === by) return exchange(pos, square, SquareSet.empty(), from);
	// The other side would answer a check first, so it doesn't stop them from taking back.
	const standing = pos.ctx().checkers;
	const passed = pos.clone();
	passed.turn = by;
	passed.epSquare = undefined;
	return exchange(passed, square, standing, from);
}

/** Whether the other side can't win the piece on a square. */
export function isSafe(pos: Chess, square: Square): boolean {
	return gainOn(pos, opposite(pos.board.get(square)!.color), square) === 0;
}

/** Two enemy pieces in line with one of a side's bishops, rooks or queens. */
export interface XRay {
	from: Square;
	/** The one it attacks. */
	front: Square;
	/** The one it would attack without the front one. */
	behind: Square;
}

export function xRays(pos: Chess, by: Color): XRay[] {
	const { board } = pos;
	const enemies = board[opposite(by)];
	const sliders = board.bishop.union(board.rook).union(board.queen).intersect(board[by]);
	return [...sliders].flatMap((from) => {
		const piece = board.get(from)!;
		return [...attacks(piece, from, board.occupied).intersect(enemies)].flatMap((front) => {
			const [behind] = attacks(piece, from, board.occupied.without(front))
				.diff(attacks(piece, from, board.occupied))
				.intersect(ray(from, front))
				.intersect(enemies);
			return behind === undefined ? [] : [{ from, front, behind }];
		});
	});
}
