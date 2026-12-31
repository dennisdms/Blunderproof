import type { Chess } from 'chessops/chess';
import type { Color, Role, Square } from 'chessops/types';
import { opposite } from 'chessops/util';
import { byRank, gainOn, MIN_GAIN } from './board';
import type { Detector } from './types';

export interface HangingPiece {
	square: Square;
	role: Role;
	/** What its side loses if it's taken, in pawns, after the best recaptures. */
	loss: number;
}

/** A side's pieces that can be won where they stand, whoever's turn it is. */
export function hangingPieces(pos: Chess, color: Color): HangingPiece[] {
	return [...pos.board[color]].flatMap((square) => {
		const { role } = pos.board.get(square)!;
		if (role === 'king') return [];
		const loss = gainOn(pos, opposite(color), square);
		return loss >= MIN_GAIN ? [{ square, role, loss }] : [];
	});
}

/** A piece that can be won where it stands. `from` is the attacker that wins the most, the
 * cheapest if several do. */
export const hanging: Detector = ({ pos, by }) =>
	hangingPieces(pos, opposite(by)).map(({ square }) => {
		const [from] = [...pos.board[by]]
			.map((sq) => ({ sq, gain: gainOn(pos, by, square, sq) }))
			.sort((a, b) => b.gain - a.gain || byRank(pos, a.sq, b.sq));
		// Taking it comes out ahead even if the attacker is taken back.
		return { kind: 'hanging', by, from: from.sq, targets: [square], safe: true };
	});
