/*
 * A chess site that games are imported from. Each site says who a player is, which months they
 * played in, and gives a month's games as PGN; importing is the same for every site.
 */

export interface SiteGame {
	pgn: string;
	/** `bullet`, `blitz`, `rapid` or `daily`. */
	timeClass: string;
	/** Standard chess from the usual starting position. */
	standard: boolean;
}

export interface Site {
	name: string;
	/** The time classes a player can pick from. */
	timeClasses: string[];
	/** Throws a `SiteError` when there's no such player. */
	profile(username: string): Promise<void>;
	/** The months the player has games in, as `YYYY-MM`, oldest first. */
	months(username: string): Promise<string[]>;
	games(username: string, month: string): Promise<SiteGame[]>;
}

/** Something the site said that the user should see, like an unknown player. */
export class SiteError extends Error {}
