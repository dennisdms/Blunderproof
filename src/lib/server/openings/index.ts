import { Chess } from 'chessops/chess';
import { makeSan, parseSan } from 'chessops/san';
import { squareRank } from 'chessops/util';
import type { BookMove, BookPosition, Opening } from '../../book';
import { positionKey } from '../../tree';
import type { Played } from './played';
import a from './a.tsv?raw';
import b from './b.tsv?raw';
import c from './c.tsv?raw';
import d from './d.tsv?raw';
import e from './e.tsv?raw';

/*
 * Named openings, from lichess-org/chess-openings (CC0): each named line's final position,
 * so a game is matched however it got there.
 */

interface Known {
	/** The position's own name, if it has one. */
	opening?: Opening;
	/** How many named lines go through it. */
	lines: number;
}

let byPosition: Map<string, Known> | undefined;

/** Every position on the way to a named one. */
function positions(): Map<string, Known> {
	if (byPosition) return byPosition;
	byPosition = new Map();
	for (const tsv of [a, b, c, d, e]) {
		for (const row of tsv.trim().split('\n').slice(1)) {
			const [eco, name, pgn] = row.split('\t');
			const pos = Chess.default();
			const pass = () => {
				const key = positionKey(pos);
				const known = byPosition!.get(key) ?? { lines: 0 };
				byPosition!.set(key, known);
				known.lines++;
				return known;
			};
			let last = pass();
			for (const san of pgn.split(/\s+/).filter((t) => !/^\d+\./.test(t))) {
				const move = parseSan(pos, san);
				if (!move) break;
				pos.play(move);
				last = pass();
			}
			last.opening = { eco, name };
		}
	}
	return byPosition;
}

/** The game's opening (the last named position it reached in its first run of them) and how many plies that run lasts. */
export function openingOf(sans: string[]): { opening: Opening | null; bookPlies: number } {
	const known = positions();
	const pos = Chess.default();
	let opening: Opening | null = null;
	let bookPlies = 0;
	for (const san of sans) {
		const move = parseSan(pos, san);
		if (!move) break;
		pos.play(move);
		const named = known.get(positionKey(pos))?.opening;
		if (!named) break;
		opening = named;
		bookPlies++;
	}
	return { opening, bookPlies };
}

/** The name of a position, if it has one. */
export const openingAt = (pos: Chess): Opening | undefined =>
	positions().get(positionKey(pos))?.opening;

/**
 * What's known of the position these moves lead to, or undefined if one of them is illegal: the
 * moves played there, then those only known because they lead into a named line, even one that
 * usually gets there another way.
 */
export function bookAt(sans: string[], played?: Played): BookPosition | undefined {
	const known = positions();
	const pos = Chess.default();
	let opening: Opening | undefined;
	for (const san of sans) {
		const move = parseSan(pos, san);
		if (!move) return undefined;
		pos.play(move);
		opening = openingAt(pos) ?? opening;
	}
	const shares = new Map(played?.(pos).map((m) => [m.san, m.share]));
	const moves: (BookMove & { lines: number })[] = [];
	for (const [from, dests] of pos.allDests()) {
		for (const to of dests) {
			const promotes = pos.board.pawn.has(from) && [0, 7].includes(squareRank(to));
			const move = { from, to, promotion: promotes ? ('queen' as const) : undefined };
			const after = pos.clone();
			after.play(move);
			const san = makeSan(pos, move);
			const next = known.get(positionKey(after));
			const share = shares.get(san);
			if (next || share !== undefined)
				moves.push({ san, share, opening: next?.opening, lines: next?.lines ?? 0 });
		}
	}
	moves.sort((a, b) => (b.share ?? 0) - (a.share ?? 0) || b.lines - a.lines);
	return { opening, moves: moves.map(({ san, opening, share }) => ({ san, opening, share })) };
}
