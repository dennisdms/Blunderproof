import { and, asc, count, eq, notExists, sql } from 'drizzle-orm';
import { parseGames } from '../games';
import type { Db } from './db/open';
import { database, databaseGame, game, type Database } from './db/schema';
import { storeGames } from './games';
import { source, type SourceId } from './sources';

/*
 * Databases: each a collection of games from a source, for now one Chess.com player's. Syncing
 * (see syncs.ts) fetches a month at a time.
 */

export const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;

/** The month `date` falls in, as `YYYY-MM`. */
export const monthOf = (date: Date) => date.toISOString().slice(0, 7);

/** Every database with how many games it has. */
export function listDatabases(db: Db) {
	return db
		.select({ database, games: count(databaseGame.gameId) })
		.from(database)
		.leftJoin(databaseGame, eq(databaseGame.databaseId, database.id))
		.groupBy(database.id)
		.orderBy(asc(sql`lower(${database.name})`))
		.all()
		.map((r) => ({ ...r.database, games: r.games }));
}

export const getDatabase = (db: Db, id: string): Database | undefined =>
	db.select().from(database).where(eq(database.id, id)).get();

export interface NewDatabase {
	name: string;
	source: SourceId;
	username: string;
	/** The player is you. */
	mine?: boolean;
	timeClasses: string[];
	/** The first month to import, `YYYY-MM`. */
	since: string;
	autoSync: boolean;
	/** The engine for games later syncs add, to analyse or review them. */
	analysisEngine?: string;
	/** Analyse games later syncs add. */
	autoAnalyze?: boolean;
	/** Put games later syncs add in Review, analysing them first. */
	autoReview?: boolean;
}

/** Creates a database after checking the source knows the player. */
export async function createDatabase(db: Db, d: NewDatabase): Promise<Database> {
	await source(d.source).profile(d.username);
	return db.insert(database).values(d).returning().get();
}

export const renameDatabase = (db: Db, id: string, name: string) =>
	db.update(database).set({ name }).where(eq(database.id, id)).run();

/** Says whether a database's games are yours, for Home to show. */
export const setMine = (db: Db, id: string, mine: boolean) =>
	db.update(database).set({ mine }).where(eq(database.id, id)).run();

export const setAutoSync = (db: Db, id: string, autoSync: boolean) =>
	db.update(database).set({ autoSync }).where(eq(database.id, id)).run();

/**
 * What a database does with games syncs add: analyse them, put them in Review, both or neither.
 * The engine is kept for next time.
 */
export function setAutomation(
	db: Db,
	id: string,
	{ analyze, review, engine }: { analyze: boolean; review: boolean; engine?: string }
) {
	db.update(database)
		.set({
			autoAnalyze: analyze,
			autoReview: review,
			...(engine ? { analysisEngine: engine } : {})
		})
		.where(eq(database.id, id))
		.run();
}

/** Deletes a database and the games no other database has. */
export function deleteDatabase(db: Db, id: string) {
	db.transaction((tx) => {
		tx.delete(database).where(eq(database.id, id)).run();
		tx.delete(game)
			.where(
				notExists(
					tx
						.select({ one: sql`1` })
						.from(databaseGame)
						.where(eq(databaseGame.gameId, game.id))
				)
			)
			.run();
	});
}

/**
 * The months to fetch, oldest first: from the last one synced (it may have gained games since),
 * or the first one asked for, up to `until`.
 */
export async function monthsToSync(d: Database, until: string): Promise<string[]> {
	const from = d.syncedThrough ?? d.since;
	const months = await source(d.source).months(d.username);
	return months.filter((m) => m >= from && m <= until);
}

/** Fetches and stores a month of the database's games, in its time classes. */
export async function syncMonth(db: Db, d: Database, month: string) {
	const games = (await source(d.source).games(d.username, month)).filter(
		(g) => g.standard && d.timeClasses.includes(g.timeClass)
	);
	const parsed = parseGames(games.map((g) => g.pgn).join('\n\n'));
	const stored = storeGames(db, d.id, parsed.games, d.source);
	db.update(database)
		.set({ syncedThrough: d.syncedThrough && d.syncedThrough > month ? d.syncedThrough : month })
		.where(eq(database.id, d.id))
		.run();
	return { ...stored, errors: games.length ? parsed.errors : [] };
}

/** Whether the database has the game. */
export const hasGame = (db: Db, databaseId: string, gameId: string) =>
	Boolean(
		db
			.select()
			.from(databaseGame)
			.where(and(eq(databaseGame.databaseId, databaseId), eq(databaseGame.gameId, gameId)))
			.get()
	);
