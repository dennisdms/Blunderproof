/** A named opening, by its code and name, e.g. C41, "Philidor Defense". */
export interface Opening {
	eco: string;
	name: string;
}

/** A known move, and the opening it leads to if that has a name. */
export interface BookMove {
	san: string;
	opening?: Opening;
}

/** What the openings list knows about a position. */
export interface BookPosition {
	/** Its opening, or the last one passed through on the way there. */
	opening?: Opening;
	/** The moves that stay in a named line, those with the most lines first. */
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
