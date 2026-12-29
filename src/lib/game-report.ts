import {
	CLASSES,
	FLAGGED,
	gameAccuracy,
	judge,
	whiteWin,
	type MoveClass,
	type PositionEval
} from './review';
import type { Path } from './tree';
import { formatScore } from './uci';

/** The sign after a move of each class. */
export const SYMBOLS: Record<MoveClass, string> = {
	book: '≡',
	best: '!!',
	excellent: '!',
	good: '✓',
	inaccuracy: '?!',
	mistake: '?',
	blunder: '??'
};

const classOf = (id: MoveClass) => CLASSES.find((c) => c.id === id)!;

/** What marks a move of a class, in the move list and on the board. */
export interface Mark {
	id: string;
	label: string;
	symbol: string;
}
export const markOf = (id: MoveClass): Mark => ({ ...classOf(id), symbol: SYMBOLS[id] });

/** What an engine's evals, as many as there are yet, say of a game: for its graph, table and marks. */
export function gameReport(ucis: string[], evals: PositionEval[], bookPlies: number) {
	const verdicts = judge(ucis, evals, bookPlies);
	const positions = Array.from({ length: ucis.length + 1 }, (_, i) => evals[i]);
	const wins = positions.map((e) => e && whiteWin(e));
	const labels = positions.map((e) =>
		!e
			? undefined
			: e.end
				? { white: '1–0', black: '0–1', draw: '½–½' }[e.end]
				: e.score && formatScore(e.score)
	);
	return {
		/** White's winning chances and the eval at each position. */
		wins,
		labels,
		accuracy: evals.length > ucis.length ? gameAccuracy(evals) : undefined,
		/** The moves worth a second look, for the graph. */
		flagged: verdicts.flatMap((v, i) =>
			v && FLAGGED.includes(v.class)
				? [{ ply: i + 1, id: v.class, label: classOf(v.class).label }]
				: []
		),
		/** Each side's move count per class. */
		counts: CLASSES.map((c) => ({
			...c,
			white: verdicts.filter((v, i) => i % 2 === 0 && v?.class === c.id).length,
			black: verdicts.filter((v, i) => i % 2 === 1 && v?.class === c.id).length
		})),
		/** A move's class, for the move list; none in a side line. */
		mark: (path: Path) => {
			if (path.length === 0 || path.some((i) => i !== 0)) return undefined;
			const v = verdicts[path.length - 1];
			return v && markOf(v.class);
		},
		/** The eval at a ply, for the eval bar. */
		evaluation: (ply: number | undefined) => {
			const win = ply === undefined ? undefined : wins[ply];
			return win === undefined ? undefined : { win, label: labels[ply!]! };
		}
	};
}

export type GameReport = ReturnType<typeof gameReport>;
