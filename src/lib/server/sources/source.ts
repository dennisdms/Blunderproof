/*
 * Where a database's games come from. Each source says who a player is, which months they
 * played in, and gives a month's games as PGN; importing is the same for every source.
 */

export interface SourceGame {
	pgn: string;
	/** `bullet`, `blitz`, `rapid` or `daily`. */
	timeClass: string;
	/** Standard chess from the usual starting position. */
	standard: boolean;
}

export interface Source {
	name: string;
	/** The time classes a database can pick from. */
	timeClasses: string[];
	/** Throws a `SourceError` when there's no such player. */
	profile(username: string): Promise<void>;
	/** The months the player has games in, as `YYYY-MM`, oldest first. */
	months(username: string): Promise<string[]>;
	games(username: string, month: string): Promise<SourceGame[]>;
}

/** Something the source said that the user should see, like an unknown player. */
export class SourceError extends Error {}
