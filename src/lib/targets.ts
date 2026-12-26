import { Chess } from 'chessops/chess';
import { makeFen, parseFen } from 'chessops/fen';
import { makeSan, makeSanAndPlay } from 'chessops/san';
import type { Color } from 'chessops/types';
import { parseUci } from 'chessops/util';
import { FLAGGED, judge, whiteWin, type MoveClass, type PositionEval } from './review';

/*
 * Reviewing your own game: its critical moments (your mistakes and the chances you missed while
 * the game was still open), whether a move you try instead is good enough, and why it went wrong.
 */

export type TargetKind = 'mistake' | 'missed';

export interface Target {
	/** The ply of your move, from 1: the board shows it after `ply` moves. */
	ply: number;
	kind: TargetKind;
	class: MoveClass;
	/** How much of your winning chances the move gave away. */
	loss: number;
}

/** At most this many critical moments per game, the costliest. */
export const MAX_TARGETS = 5;
/** Your winning chances between these, the game is still open. */
const OPEN = [10, 90];
/** A move is good enough if it gives away less than this much of the mover's winning chances. */
export const TOLERANCE = 10;

const costly: MoveClass[] = ['mistake', 'blunder'];

/** Your winning chances at a position, 0–100. */
export const winFor = (e: PositionEval | undefined, side: Color): number | undefined => {
	const w = e && whiteWin(e);
	return w === undefined ? undefined : side === 'white' ? w : 100 - w;
};

/**
 * The game's critical moments for `side`, in the order played: your mistakes and blunders, and
 * your replies that didn't punish the opponent's (an inaccuracy or worse right after one).
 * Mistakes once the game was decided don't count, nor chances missed after the opponent's
 * mistake decided it, unless it was still open before.
 */
export function findTargets(
	ucis: string[],
	evals: PositionEval[],
	bookPlies: number,
	side: Color
): Target[] {
	const verdicts = judge(ucis, evals, bookPlies);
	const open = (i: number) => {
		const w = winFor(evals[i], side);
		return w !== undefined && w >= OPEN[0] && w <= OPEN[1];
	};
	const targets: Target[] = [];
	verdicts.forEach((v, i) => {
		if (!v || (i % 2 === 0) !== (side === 'white')) return;
		const before = verdicts[i - 1];
		const kind: TargetKind | undefined =
			costly.includes(v.class) && open(i)
				? 'mistake'
				: FLAGGED.includes(v.class) && before && costly.includes(before.class) && open(i - 1)
					? 'missed'
					: undefined;
		if (kind) targets.push({ ply: i + 1, kind, class: v.class, loss: v.loss });
	});
	return targets
		.sort((a, b) => b.loss - a.loss)
		.slice(0, MAX_TARGETS)
		.sort((a, b) => a.ply - b.ply);
}

/** Whether a move is good enough: White's chances `before` with the best move, `after` with it. */
export function acceptable(before: number, after: number, mover: Color): boolean {
	return (mover === 'white' ? before - after : after - before) < TOLERANCE;
}

/** A refutation is played out this far at most. */
export const REFUTATION_PLIES = 6;

/**
 * Whether a refutation has gone far enough: after `plies` moves, the last one `lastSan`, and
 * the engine's next move `nextSan` (if any). It stops once neither is a capture, check or
 * promotion, so the gain is clear.
 */
export function refutationOver(plies: number, lastSan: string, nextSan?: string): boolean {
	const forcing = (san: string) => /[x+#=]/.test(san);
	return plies >= REFUTATION_PLIES || (!forcing(lastSan) && !(nextSan && forcing(nextSan)));
}

/** Why a move went wrong, as you see it afterwards. */
export const CAUSES = [
	{ id: 'threat', label: 'Missed their threat' },
	{ id: 'forcing', label: 'Didn’t check forcing moves' },
	{ id: 'calculation', label: 'Calculated wrong' },
	{ id: 'plan', label: 'Wrong plan or evaluation' },
	{ id: 'time', label: 'Time trouble' },
	{ id: 'opening', label: 'Opening knowledge' },
	{ id: 'rushed', label: 'Rushed' }
] as const;

export type Cause = (typeof CAUSES)[number]['id'];

export const isCause = (value: unknown): value is Cause => CAUSES.some((c) => c.id === value);

export type TimeClass = 'bullet' | 'blitz' | 'rapid' | 'daily';

export const TIME_CLASS_LABELS: Record<TimeClass, string> = {
	bullet: 'Bullet',
	blitz: 'Blitz',
	rapid: 'Rapid',
	daily: 'Daily'
};

/** How a game's time control is classed, as Chess.com does: by base time plus 40 increments. */
export function timeClass(tc: string | null): TimeClass | undefined {
	if (!tc) return undefined;
	if (/^1\/\d+$/.test(tc)) return 'daily';
	const live = tc.match(/^(\d+)(?:\+(\d+))?$/);
	if (!live) return undefined;
	const total = Number(live[1]) + 40 * Number(live[2] ?? 0);
	return total < 180 ? 'bullet' : total < 600 ? 'blitz' : 'rapid';
}

export type GameResult = 'won' | 'lost' | 'drawn';

/** How the game went for `side`; undefined while it's unfinished. */
export function resultFor(result: string, side: Color): GameResult | undefined {
	if (result === '1/2-1/2') return 'drawn';
	if (result === '1-0') return side === 'white' ? 'won' : 'lost';
	if (result === '0-1') return side === 'black' ? 'won' : 'lost';
	return undefined;
}

/** One of the engine's top lines in a position: its moves, as UCI, and White's chances after them. */
export interface TopLine {
	pv: string[];
	win: number;
}

/** How many of the engine's top lines a review keeps for each position. */
export const TOP_LINES = 5;

/**
 * A critical moment's lines, worked out when the game is analysed for review: the top lines in
 * the position before your move, and at each of your turns on the refutation, keyed by the
 * moves from the position after your move that lead there (`''` for that position).
 */
export interface MomentLines {
	better: TopLine[];
	refutation: Record<string, TopLine[]>;
}

/** Searches a position for its top lines, best first. */
export type Search = (fen: string) => Promise<TopLine[]>;

/**
 * Works out a moment's lines with `search`: before your move, and for a mistake, along the
 * engine's refutation from `after` until it's over.
 */
export async function prepareLines(
	before: string,
	after: string | undefined,
	search: Search
): Promise<MomentLines> {
	const better = await search(before);
	const refutation: Record<string, TopLine[]> = {};
	if (!after) return { better, refutation };
	const pos = Chess.fromSetup(parseFen(after).unwrap()).unwrap();
	const path: string[] = [];
	let plies = 0;
	while (!pos.isEnd()) {
		const lines = await search(makeFen(pos.toSetup()));
		refutation[path.join(' ')] = lines;
		const [yours, reply, next] = (lines[0]?.pv ?? []).map(parseUci);
		if (!yours || !pos.isLegal(yours)) break;
		pos.play(yours);
		if (!reply || !pos.isLegal(reply)) break;
		const replySan = makeSanAndPlay(pos, reply);
		plies += 2;
		const nextSan = next && pos.isLegal(next) ? makeSan(pos, next) : undefined;
		if (refutationOver(plies, replySan, nextSan) || pos.isEnd()) break;
		path.push(lines[0].pv[0], lines[0].pv[1]);
	}
	return { better, refutation };
}

/**
 * Whether `uci` is good enough by a position's stored top lines, for the side to move, which has
 * `legal` moves: undefined when the lines can't say, and the move needs the engine.
 */
export function judgeByLines(
	lines: TopLine[],
	uci: string,
	mover: Color,
	legal: number
): boolean | undefined {
	const best = lines[0];
	if (!best) return undefined;
	const line = lines.find((l) => l.pv[0] === uci);
	if (line) return acceptable(best.win, line.win, mover);
	// Every move is listed, or even the last listed isn't good enough: one that isn't listed is worse.
	if (lines.length >= legal || !acceptable(best.win, lines.at(-1)!.win, mover)) return false;
	return undefined;
}
