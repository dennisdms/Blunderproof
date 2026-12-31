import type { Chess } from 'chessops/chess';
import type { Color, Square } from 'chessops/types';
import { gainOn, isSafe, MIN_GAIN, VALUE, xRays, type XRay } from './board';
import type { Detector } from './types';

/** Whether the piece behind falls wherever the king in front steps. */
function winsBehindKing(pos: Chess, by: Color, { from, front, behind }: XRay): boolean {
	const steps: Square[] = [...pos.dests(front)];
	return (
		steps.length > 0 &&
		steps.every((to) => {
			const next = pos.clone();
			next.play({ from: front, to });
			return gainOn(next, by, behind, from) >= MIN_GAIN;
		})
	);
}

/** Whether the piece in front has to move, and the one behind falls once it has. */
function winsBehindPiece(pos: Chess, by: Color, { from, front, behind }: XRay): boolean {
	const role = (sq: Square) => pos.board.get(sq)!.role;
	if (role(behind) === 'king' || VALUE[role(front)] < VALUE[role(behind)]) return false;
	if (gainOn(pos, by, front, from) < MIN_GAIN) return false;
	const moved = pos.clone();
	moved.board.take(front);
	return gainOn(moved, by, behind, from) >= MIN_GAIN;
}

/**
 * A pin the other way round: the king, or a piece worth at least as much, has to move and gives up
 * the one behind it. The targets are the piece in front, then the one behind it.
 */
export const skewer: Detector = ({ pos, by }) =>
	xRays(pos, by).flatMap((line) => {
		const wins = pos.board.king.has(line.front) ? winsBehindKing : winsBehindPiece;
		if (!wins(pos, by, line)) return [];
		const { from, front, behind } = line;
		return [{ kind: 'skewer', by, from, targets: [front, behind], safe: isSafe(pos, from) }];
	});
