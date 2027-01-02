import type { Score } from './uci';

/** A named opening, by its code and name, e.g. C41, "Philidor Defense". */
export interface Opening {
	eco: string;
	name: string;
}

/** A known move, and the opening it leads to if that has a name. */
export interface BookMove {
	san: string;
	opening?: Opening;
	/** How often it's played here, in percent of games; undefined if only known by name. */
	share?: number;
}

/** What the openings list knows about a position. */
export interface BookPosition {
	/** Its opening, or the last one passed through on the way there. */
	opening?: Opening;
	/** The moves played here, most played first, then others that stay in a named line. */
	moves: BookMove[];
}

const seen = new Map<string, BookPosition>();

/** Looks up the position these moves lead to on the server, once. */
export async function lookUpBook(sans: string[]): Promise<BookPosition> {
	const moves = sans.join(' ');
	const known = seen.get(moves);
	if (known) return known;
	const res = await fetch(`/openings?${new URLSearchParams({ moves })}`);
	if (!res.ok) throw new Error('The openings couldn’t be loaded.');
	const book = (await res.json()) as BookPosition;
	seen.set(moves, book);
	return book;
}

/** What an engine makes of moves, by SAN. */
export type MoveScores = Partial<Record<string, Score>>;

const scored = new Map<string, MoveScores>();

/** Has an engine on the server evaluate these moves in a position, once. */
export async function scoreMoves(
	engine: string,
	fen: string,
	moves: string[],
	signal: AbortSignal
): Promise<MoveScores> {
	const key = `${engine} ${fen}`;
	const known = scored.get(key);
	if (known) return known;
	const res = await fetch('/openings/scores', {
		method: 'POST',
		headers: { 'content-type': 'application/json' },
		body: JSON.stringify({ engine, fen, moves }),
		signal
	});
	if (!res.ok) throw new Error('The engine couldn’t evaluate the moves.');
	const scores = (await res.json()) as MoveScores;
	scored.set(key, scores);
	return scores;
}
