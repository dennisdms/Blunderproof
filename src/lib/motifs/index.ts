import type { Chess } from 'chessops/chess';
import type { NormalMove } from 'chessops/types';
import { discovery } from './discovery';
import { fork } from './fork';
import { hanging } from './hanging';
import { pin } from './pin';
import { skewer } from './skewer';
import type { Detector, Motif, MotifKind, Scene } from './types';

/*
 * Tactical motifs, from the board alone: no engine, no evals, and nothing passed in is changed.
 * To add one: name it in `MotifKind`, write its detector in a file of its own, and list it here.
 */

export const DETECTORS: Record<MotifKind, Detector> = { hanging, fork, pin, skewer, discovery };

export const MOTIF_KINDS = Object.keys(DETECTORS) as MotifKind[];

/** The motifs on the board for a side, of the given kinds. */
export function findMotifs(scene: Scene, kinds: MotifKind[] = MOTIF_KINDS): Motif[] {
	return kinds.flatMap((kind) => DETECTORS[kind](scene));
}

/** The motifs a legal move makes for the side playing it, without those it had already. */
export function motifsOfMove(
	before: Chess,
	move: NormalMove,
	kinds: MotifKind[] = MOTIF_KINDS
): Motif[] {
	const by = before.turn;
	const pos = before.clone();
	pos.play(move);
	// By target, not by `from`: a bishop that steps back along its pin doesn't make a new one.
	const key = (m: Motif) => [m.kind, m.safe, ...m.targets].join(' ');
	const had = new Set(findMotifs({ pos: before, by }, kinds).map(key));
	return findMotifs({ pos, by, played: { before, move } }, kinds).filter((m) => !had.has(key(m)));
}

export { hangingPieces, type HangingPiece } from './hanging';
export { VALUE } from './board';
export type { Detector, Motif, MotifKind, Scene } from './types';
