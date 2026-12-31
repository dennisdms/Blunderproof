import { attacks } from 'chessops/attacks';
import { opposite } from 'chessops/util';
import { gainOn, isSafe, MIN_GAIN, byRank } from './board';
import type { Detector } from './types';

/**
 * One piece attacks two or more: the king, or pieces it would win by taking them. The targets are
 * the king first, then from the most valuable.
 */
export const fork: Detector = ({ pos, by }) =>
	[...pos.board[by]].flatMap((from) => {
		const targets = [...attacks(pos.board.get(from)!, from, pos.board.occupied)]
			.filter((sq) => pos.board[opposite(by)].has(sq))
			.filter((sq) => pos.board.king.has(sq) || gainOn(pos, by, sq, from) >= MIN_GAIN)
			.sort((a, b) => byRank(pos, b, a));
		if (targets.length < 2) return [];
		return [{ kind: 'fork', by, from, targets, safe: isSafe(pos, from) }];
	});
