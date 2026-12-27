import type { Color } from 'chessops/types';
import { winPercent, type Score } from './uci';

/*
 * Judging a game from an engine's evals: White's winning chances at each position, a class for
 * each move by how much of their chances the mover gave away, and each side's accuracy.
 */

/** What the engine made of the position after a ply; index 0 is the starting position. */
export interface PositionEval {
	/** From White's side; absent when the game is over there. */
	score?: Score;
	/** The engine's best line from here, as UCI. */
	pv?: string[];
	/** The game is over here: who won, or a draw. */
	end?: Color | 'draw';
	depth?: number;
}

export type MoveClass =
	'book' | 'best' | 'excellent' | 'good' | 'inaccuracy' | 'mistake' | 'blunder';

/** The classes in order, best first. */
export const CLASSES: { id: MoveClass; label: string }[] = [
	{ id: 'book', label: 'Book' },
	{ id: 'best', label: 'Best' },
	{ id: 'excellent', label: 'Excellent' },
	{ id: 'good', label: 'Good' },
	{ id: 'inaccuracy', label: 'Inaccuracy' },
	{ id: 'mistake', label: 'Mistake' },
	{ id: 'blunder', label: 'Blunder' }
];

/** Flagged moves: the ones worth a second look. */
export const FLAGGED: MoveClass[] = ['inaccuracy', 'mistake', 'blunder'];

/** White's winning chances, 0–100, at a position. */
export function whiteWin(e: PositionEval): number | undefined {
	if (e.end) return e.end === 'white' ? 100 : e.end === 'black' ? 0 : 50;
	return e.score && winPercent(e.score);
}

export interface MoveVerdict {
	class: MoveClass;
	/** How much of their winning chances the mover gave away, 0–100. */
	loss: number;
	/** The mover's accuracy on this move, 0–100. */
	accuracy: number;
}

/**
 * A verdict per move, given the evals of every position (`moves.length + 1`, starting with the
 * initial one) and how many of the first moves are opening theory. Moves whose positions aren't
 * evaluated yet are undefined.
 */
export function judge(
	moves: string[],
	evals: PositionEval[],
	bookPlies: number
): (MoveVerdict | undefined)[] {
	return moves.map((uci, i) => {
		const best = evals[i]?.pv?.[0] === uci;
		const v = verdict(i % 2 === 0 ? 'white' : 'black', evals[i], evals[i + 1], best);
		return v && i < bookPlies ? { ...v, class: 'book' } : v;
	});
}

/**
 * The verdict on one move by `mover`, given the evals before and after it and whether it was the
 * engine's `best` move; undefined while either eval is missing.
 */
export function verdict(
	mover: Color,
	before: PositionEval | undefined,
	after: PositionEval | undefined,
	best: boolean
): MoveVerdict | undefined {
	const from = before && whiteWin(before);
	const to = after && whiteWin(after);
	if (from === undefined || to === undefined) return undefined;
	const loss = Math.max(0, mover === 'white' ? from - to : to - from);
	const accuracy = moveAccuracy(loss);
	if (best) return { class: 'best', loss, accuracy };
	const cls: MoveClass =
		loss < 2
			? 'excellent'
			: loss < 5
				? 'good'
				: loss < 10
					? 'inaccuracy'
					: loss < 20
						? 'mistake'
						: 'blunder';
	return { class: cls, loss, accuracy };
}

/** Lichess's accuracy for a move that gave away `loss` of the mover's winning chances. */
export function moveAccuracy(loss: number): number {
	if (loss <= 0) return 100;
	const raw = 103.1668100711649 * Math.exp(-0.04354415386753951 * loss) - 3.166924740191411;
	// Lichess adds a point for the engine not being perfect either.
	return Math.min(100, Math.max(0, raw + 1));
}

/**
 * Each side's accuracy over the game, by Lichess's formula: the mean of a mean weighted by how
 * volatile the position was around each move, and the harmonic mean, so one blunder counts.
 */
export function gameAccuracy(evals: PositionEval[]): Record<Color, number> | undefined {
	const wins = evals.map(whiteWin);
	if (wins.length < 2 || wins.some((w) => w === undefined)) return undefined;
	const values = wins as number[];
	const plies = values.length - 1;
	const size = Math.min(8, Math.max(2, Math.floor(plies / 10)));
	const windows = [
		...Array.from({ length: Math.max(0, Math.min(size, values.length) - 2) }, () =>
			values.slice(0, size)
		),
		...Array.from({ length: Math.max(0, values.length - size + 1) }, (_, i) =>
			values.slice(i, i + size)
		)
	];
	const weights = windows.map((w) => Math.min(12, Math.max(0.5, deviation(w))));
	const per: Record<Color, { accuracy: number; weight: number }[]> = { white: [], black: [] };
	for (let i = 0; i < plies; i++) {
		const white = i % 2 === 0;
		const loss = white ? values[i] - values[i + 1] : values[i + 1] - values[i];
		per[white ? 'white' : 'black'].push({ accuracy: moveAccuracy(loss), weight: weights[i] });
	}
	const side = (moves: { accuracy: number; weight: number }[]) => {
		if (moves.length === 0) return 100;
		const total = moves.reduce((s, m) => s + m.weight, 0);
		const weighted = moves.reduce((s, m) => s + m.accuracy * m.weight, 0) / total;
		const harmonic = moves.some((m) => m.accuracy === 0)
			? 0
			: moves.length / moves.reduce((s, m) => s + 1 / m.accuracy, 0);
		return (weighted + harmonic) / 2;
	};
	return { white: side(per.white), black: side(per.black) };
}

function deviation(xs: number[]): number {
	const mean = xs.reduce((a, b) => a + b, 0) / xs.length;
	return Math.sqrt(xs.reduce((s, x) => s + (x - mean) ** 2, 0) / xs.length);
}
