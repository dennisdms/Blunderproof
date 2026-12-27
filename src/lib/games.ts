import { Chess } from 'chessops/chess';
import { makeBoardFen, makeFen } from 'chessops/fen';
import { emptyHeaders, makePgn, parseComment, parsePgn, startingPosition } from 'chessops/pgn';
import { makeSan, parseSan } from 'chessops/san';
import { makeUci } from 'chessops/util';
import type { MoveNode, Tree } from './tree';
import { engineUci } from './uci';

/** A game read from PGN: its players, result and main line. */
export interface ParsedGame {
	white: string;
	black: string;
	whiteElo: number | null;
	blackElo: number | null;
	result: string;
	timeControl: string | null;
	playedAt: Date | null;
	/** The game's page on the site it was played on, when the PGN links to one. */
	link: string | null;
	moves: string[];
	clocks: (number | null)[] | null;
	pgn: string;
}

export interface GamesImport {
	games: ParsedGame[];
	errors: string[];
}

const START = makeFen(Chess.default().toSetup());

/** Reads every game in PGN text; games that can't be read are listed in `errors`. */
export function parseGames(text: string): GamesImport {
	const games: ParsedGame[] = [];
	const errors: string[] = [];
	const parsed = parsePgn(text, emptyHeaders);
	parsed.forEach((game, g) => {
		const h = game.headers;
		const white = h.get('White') || '?';
		const black = h.get('Black') || '?';
		const name = `Game ${g + 1} (${white} vs ${black})`;
		const start = startingPosition(h);
		if (start.isErr || start.value.rules !== 'chess' || makeFen(start.value.toSetup()) !== START) {
			errors.push(`${name}: only standard chess from the usual starting position is supported`);
			return;
		}
		const pos = start.value;
		const moves: string[] = [];
		const clocks: (number | null)[] = [];
		for (const node of game.moves.mainlineNodes()) {
			const move = parseSan(pos, node.data.san);
			if (!move) {
				errors.push(`${name}: illegal move ${node.data.san} at ply ${moves.length + 1}`);
				return;
			}
			moves.push(makeSan(pos, move));
			pos.play(move);
			const clock = (node.data.comments ?? []).map(parseComment).find((c) => c.clock !== undefined);
			clocks.push(clock?.clock ?? null);
		}
		if (moves.length === 0) {
			errors.push(`${name}: no moves`);
			return;
		}
		const site = h.get('Site');
		games.push({
			white,
			black,
			whiteElo: elo(h.get('WhiteElo')),
			blackElo: elo(h.get('BlackElo')),
			result: h.get('Result') || '*',
			timeControl: h.get('TimeControl') || null,
			playedAt: playedAt(h),
			link: h.get('Link') || (site && /^https?:\/\//.test(site) ? site : null),
			moves,
			clocks: clocks.some((c) => c !== null) ? clocks : null,
			pgn: makePgn(game)
		});
	});
	if (parsed.length === 0) errors.push('No games found in PGN');
	return { games, errors };
}

function elo(value: string | undefined): number | null {
	const n = Number(value);
	return value && Number.isInteger(n) && n > 0 ? n : null;
}

/** When the game was played, from `UTCDate`/`UTCTime` or `Date`/`Time`; null unless the date is complete. */
function playedAt(h: Map<string, string>): Date | null {
	const utc = h.has('UTCDate');
	const date = h.get(utc ? 'UTCDate' : 'Date')?.match(/^(\d{4})\.(\d{2})\.(\d{2})$/);
	if (!date) return null;
	const time = h.get(utc ? 'UTCTime' : 'Time')?.match(/^(\d{2}):(\d{2}):(\d{2})$/);
	const [, y, m, d] = date.map(Number);
	const [, hh, mm, ss] = time ? time.map(Number) : [0, 0, 0, 0];
	const at = new Date(Date.UTC(y, m - 1, d, hh, mm, ss));
	return Number.isNaN(at.getTime()) ? null : at;
}

/** A game's moves as a one-line tree, for the move list and board. */
export function gameTree(moves: string[]): Tree {
	const root: Tree = { children: [] };
	let at: Tree | MoveNode = root;
	for (const san of moves) {
		const node: MoveNode = { san, children: [] };
		at.children.push(node);
		at = node;
	}
	return root;
}

/** A PGN time control, e.g. `600+5`, as people say it: `10+5`, `3 min`; daily games as days per move. */
export function formatTimeControl(tc: string | null): string {
	if (!tc || tc === '-' || tc === '?') return '—';
	const daily = tc.match(/^1\/(\d+)$/);
	if (daily) return `${Number(daily[1]) / 86400}d`;
	const live = tc.match(/^(\d+)(?:\+(\d+))?$/);
	if (!live) return tc;
	const base = Number(live[1]);
	const increment = live[2] && live[2] !== '0' ? live[2] : undefined;
	const minutes = base >= 60 ? String(base / 60).replace(/\.(\d)\d+$/, '.$1') : `${base}s`;
	if (increment) return `${minutes}+${increment}`;
	return base >= 60 ? `${minutes} min` : minutes;
}

/**
 * How long each move took, in seconds, from the clock after each move: the time it left minus what
 * was left before, plus the increment. Unknown without clocks, and for daily games.
 */
export function moveTimes(
	clocks: (number | null)[] | null,
	tc: string | null
): (number | undefined)[] {
	const live = tc?.match(/^(\d+)(?:\+(\d+))?$/);
	if (!clocks || !live) return [];
	const [base, increment] = [Number(live[1]), Number(live[2] ?? 0)];
	return clocks.map((clock, i) => {
		const before = i < 2 ? base : clocks[i - 2];
		if (clock == null || before == null) return undefined;
		return Math.max(0, before - clock + increment);
	});
}

/**
 * Each side's clock at `ply`, in seconds, from the last move they made, or the starting time
 * before their first; and whose is running. Unknown without clocks.
 */
export function clocksAt(
	clocks: (number | null)[] | null,
	tc: string | null,
	ply: number
): { white?: number; black?: number; running: 'white' | 'black' } | undefined {
	if (!clocks) return undefined;
	const start = Number(tc?.match(/^(\d+)(?:\+\d+)?$/)?.[1]) || undefined;
	const at = (side: 0 | 1) => {
		for (let i = ply - 1; i >= 0; i--) if (i % 2 === side && clocks[i] != null) return clocks[i]!;
		return start;
	};
	return {
		white: at(0),
		black: at(1),
		running: ply % 2 === 0 ? 'white' : 'black'
	};
}

/** Seconds on a clock, as `m:ss`, or `h:mm:ss` from an hour. */
export function formatClock(s: number | undefined): string {
	if (s === undefined) return '—';
	const h = Math.floor(s / 3600);
	const m = Math.floor((s % 3600) / 60);
	const sec = Math.floor(s % 60);
	return h
		? `${h}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`
		: `${m}:${String(sec).padStart(2, '0')}`;
}

/** A game's moves as engines write them, and the position before each move and after the last, as FEN. */
export function replay(sans: string[]): { ucis: string[]; fens: string[] } {
	const pos = Chess.default();
	const ucis: string[] = [];
	const fens = [makeFen(pos.toSetup())];
	for (const san of sans) {
		const move = parseSan(pos, san);
		if (!move) break;
		ucis.push(engineUci(pos, move));
		pos.play(move);
		fens.push(makeFen(pos.toSetup()));
	}
	return { ucis, fens };
}

/** The pieces where a game's moves end, as FEN, and its last move, as UCI. */
export function lastPosition(sans: string[]): { fen: string; lastMove?: string } {
	const pos = Chess.default();
	let last: string | undefined;
	for (const san of sans) {
		const move = parseSan(pos, san);
		if (!move) break;
		last = makeUci(move);
		pos.play(move);
	}
	return { fen: makeBoardFen(pos.board), lastMove: last };
}

/** A month as `YYYY-MM`, the way people say it: `Mar 2024`. */
export const formatMonth = (month: string) =>
	new Date(`${month}-01T00:00:00Z`).toLocaleDateString(undefined, {
		month: 'short',
		year: 'numeric',
		timeZone: 'UTC'
	});
