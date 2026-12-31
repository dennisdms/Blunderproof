import { byRank, gainOn, isSafe, MIN_GAIN, VALUE, xRays } from './board';
import type { Detector, Motif } from './types';

/**
 * A piece can't move, or it would give up the king, or a queen or rook worth more than itself,
 * behind it. A pawn in front of a rook doesn't count: it's rarely in anyone's way. The targets are
 * the pinned piece, then the one behind it; pins to the king come first, then to a queen.
 */
export const pin: Detector = ({ pos, by }) =>
	xRays(pos, by)
		.filter(({ from, front, behind }) => {
			const pinned = pos.board.get(front)!.role;
			const shielded = pos.board.get(behind)!.role;
			if (pinned === 'king') return false;
			if (shielded === 'king') return true;
			if (shielded !== 'queen' && (shielded !== 'rook' || pinned === 'pawn')) return false;
			if (VALUE[pinned] >= VALUE[shielded]) return false;
			const moved = pos.clone();
			moved.board.take(front);
			return gainOn(moved, by, behind, from) >= MIN_GAIN;
		})
		.sort((a, b) => byRank(pos, b.behind, a.behind))
		.map(({ from, front, behind }): Motif => ({
			kind: 'pin',
			by,
			from,
			targets: [front, behind],
			safe: isSafe(pos, from)
		}));
