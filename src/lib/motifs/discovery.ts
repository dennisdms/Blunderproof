import { attacks, between } from 'chessops/attacks';
import { opposite } from 'chessops/util';
import { gainOn, isSafe, MIN_GAIN } from './board';
import type { Detector } from './types';

/**
 * A move opens the line of a piece behind the one moved, which now attacks the king, or a piece it
 * would win. `from` is the piece behind; each target is a discovery of its own.
 */
export const discovery: Detector = ({ pos, by, played }) => {
	if (!played) return [];
	const { before, move } = played;
	const { board } = pos;
	const sliders = board.bishop
		.union(board.rook)
		.union(board.queen)
		.intersect(board[by])
		// Not the piece moved, nor the rook of a castling move.
		.intersect(before.board[by])
		.without(move.to);
	return [...sliders].flatMap((from) => {
		const piece = board.get(from)!;
		return [...attacks(piece, from, board.occupied).intersect(board[opposite(by)])]
			.filter((sq) => between(from, sq).has(move.from))
			.filter((sq) => board.king.has(sq) || gainOn(pos, by, sq, from) >= MIN_GAIN)
			.map((sq) => ({
				kind: 'discovery' as const,
				by,
				from,
				targets: [sq],
				safe: isSafe(pos, from)
			}));
	});
};
