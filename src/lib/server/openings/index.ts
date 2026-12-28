import { Chess } from 'chessops/chess';
import { parseSan } from 'chessops/san';
import { positionKey } from '../../tree';
import a from './a.tsv?raw';
import b from './b.tsv?raw';
import c from './c.tsv?raw';
import d from './d.tsv?raw';
import e from './e.tsv?raw';

/*
 * Named openings, from lichess-org/chess-openings (CC0): each named line's final position,
 * so a game is matched however it got there.
 */

export interface Opening {
	eco: string;
	name: string;
}

let byPosition: Map<string, Opening> | undefined;

function positions(): Map<string, Opening> {
	if (byPosition) return byPosition;
	byPosition = new Map();
	for (const tsv of [a, b, c, d, e]) {
		for (const row of tsv.trim().split('\n').slice(1)) {
			const [eco, name, pgn] = row.split('\t');
			const pos = Chess.default();
			for (const san of pgn.split(/\s+/).filter((t) => !/^\d+\./.test(t))) {
				const move = parseSan(pos, san);
				if (!move) break;
				pos.play(move);
			}
			byPosition.set(positionKey(pos), { eco, name });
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
		const named = known.get(positionKey(pos));
		if (!named) break;
		opening = named;
		bookPlies++;
	}
	return { opening, bookPlies };
}

/** The name of a position, if it has one. */
export const openingAt = (pos: Chess): Opening | undefined => positions().get(positionKey(pos));
