import { castlingSide, type Position } from 'chessops/chess';
import { makeSanAndPlay } from 'chessops/san';
import type { Color, Move } from 'chessops/types';
import { makeUci, parseUci } from 'chessops/util';

/*
 * Reading what a UCI engine says about a position: its evaluation and best lines.
 */

/** In centipawns, or moves to mate (negative when getting mated). */
export type Score = { cp: number } | { mate: number };

export interface EngineLine {
	/** 1 for the engine's best line, 2 for the next, and so on. */
	rank: number;
	depth: number;
	/** From White's side. */
	score: Score;
	/** The line's moves, as UCI. */
	pv: string[];
}

/** A line from `info … pv …` output, with the score from White's side; undefined for other output. */
export function parseInfo(text: string, turn: Color): EngineLine | undefined {
	const t = text.trim().split(/\s+/);
	if (t[0] !== 'info') return;
	const at = (key: string) => t.indexOf(key);
	const pvAt = at('pv');
	const scoreAt = at('score');
	const depthAt = at('depth');
	// Bound scores come from an unfinished search and jump around; wait for the exact one.
	if (
		pvAt === -1 ||
		scoreAt === -1 ||
		depthAt === -1 ||
		t.includes('lowerbound') ||
		t.includes('upperbound')
	)
		return;
	const value = Number(t[scoreAt + 2]);
	const sign = turn === 'white' ? 1 : -1;
	const score: Score | undefined =
		t[scoreAt + 1] === 'cp'
			? { cp: sign * value }
			: t[scoreAt + 1] === 'mate'
				? { mate: sign * value }
				: undefined;
	if (!score || Number.isNaN(value)) return;
	const multipv = at('multipv');
	return {
		rank: multipv === -1 ? 1 : Number(t[multipv + 1]),
		depth: Number(t[depthAt + 1]),
		score,
		pv: t.slice(pvAt + 1)
	};
}

/** White's winning chances, 0–100, by the Lichess formula. */
export function winPercent(score: Score): number {
	if ('mate' in score) return score.mate > 0 ? 100 : 0;
	return 50 + 50 * (2 / (1 + Math.exp(-0.00368 * score.cp)) - 1);
}

/** Like "+0.35", "−1.20" or "M3"/"−M3", from White's side. */
export function formatScore(score: Score): string {
	if ('mate' in score) return `${score.mate < 0 ? '−' : ''}M${Math.abs(score.mate)}`;
	const pawns = (Math.abs(score.cp) / 100).toFixed(2);
	return score.cp > 0 ? `+${pawns}` : score.cp < 0 ? `−${pawns}` : pawns;
}

/**
 * A move in `pos` as engines write it. Only castling differs: chessops has the king take its own
 * rook (e1h1), engines have it go two squares (e1g1).
 */
export function engineUci(pos: Position, move: Move): string {
	const side = castlingSide(pos, move);
	if (!side || !('from' in move)) return makeUci(move);
	const rank = move.from - (move.from % 8);
	return makeUci({ from: move.from, to: rank + (side === 'h' ? 6 : 2) });
}

/** The line's moves as SAN, stopping at the first one that isn't legal. */
export function pvSans(pos: Position, pv: string[]): string[] {
	const p = pos.clone();
	const sans: string[] = [];
	for (const uci of pv) {
		const move = parseUci(uci);
		if (!move || !p.isLegal(move)) break;
		sans.push(makeSanAndPlay(p, move));
	}
	return sans;
}

/** The likeliest moves people play in `pos`, as SAN; tiny chances are left out. */
export const likelySans = (pos: Position, moves: { uci: string; percent: number }[]) =>
	moves
		.filter((m) => m.percent >= 1)
		.slice(0, 8)
		.flatMap((m) => pvSans(pos, [m.uci]).map((san) => ({ ...m, san })));

/** A move and how likely it is, from Lc0's `VerboseMoveStats` output; undefined for other output. */
export function parseMoveStat(text: string): { uci: string; percent: number } | undefined {
	const m = /^info string ([a-h][1-8][a-h][1-8][nbrq]?)\s.*\(P:\s*([\d.]+)%\)/.exec(text.trim());
	return m ? { uci: m[1], percent: Number(m[2]) } : undefined;
}
