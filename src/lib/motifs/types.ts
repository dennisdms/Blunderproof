import type { Chess } from 'chessops/chess';
import type { Color, NormalMove, Square } from 'chessops/types';

export type MotifKind = 'hanging' | 'fork' | 'pin' | 'skewer' | 'discovery';

/** A pattern on the board that's good for one side. */
export interface Motif {
	kind: MotifKind;
	/** The side it's good for. */
	by: Color;
	/** Where the piece that does it stands: the one that captures, forks, pins… */
	from: Square;
	/** The pieces it's against. The order depends on the kind: see its detector. */
	targets: Square[];
	/** Whether the piece on `from` is safe there. If not, the other side can win it instead. */
	safe: boolean;
}

/** What a detector looks at. */
export interface Scene {
	pos: Chess;
	/** The side to find motifs for, whoever's turn it is. */
	by: Color;
	/** The move that led here, if known: some motifs, like a discovery, only come from a move. */
	played?: { before: Chess; move: NormalMove };
}

/** Finds every motif of one kind. It must not change the scene. */
export type Detector = (scene: Scene) => Motif[];
