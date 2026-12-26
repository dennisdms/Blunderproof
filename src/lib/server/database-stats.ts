import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import { lastPosition } from '../games';
import { resultFor } from '../targets';
import type { Db } from './db/open';
import { analysis, databaseGame, game } from './db/schema';
import { playerSide } from './games';
import { openingOf } from './openings';

/* What a database's page says about its games together: accuracy over time and score by opening. */

/** How many of the latest analysed games the accuracy covers. */
const RECENT = 30;
const OPENINGS = 5;

const newest = desc(sql`coalesce(${game.playedAt}, ${game.createdAt} * 1000)`);

/**
 * Something worked out from each game's moves, remembered for as long as the server runs: a
 * stored game's moves never change, and working through a whole database's takes a while.
 */
function remembered<T>(work: (moves: string[]) => T) {
	const known = new Map<string, T>();
	return (db: Db, ids: string[]): Map<string, T> => {
		const missing = ids.filter((id) => !known.has(id));
		// In batches, as SQLite limits how many values a query takes.
		for (let i = 0; i < missing.length; i += 500) {
			const rows = db
				.select({ id: game.id, moves: game.moves })
				.from(game)
				.where(inArray(game.id, missing.slice(i, i + 500)))
				.all();
			for (const { id, moves } of rows) known.set(id, work(moves));
		}
		return new Map(ids.flatMap((id) => (known.has(id) ? [[id, known.get(id)!]] : [])));
	};
}

/** How each game ended up on the board. */
export const finalPositions = remembered(lastPosition);

/** Each game's opening by its family, e.g. "Sicilian Defense" for any line of it. */
const openings = remembered((moves) => openingOf(moves).opening?.name.split(':')[0]);

/** The player's accuracy in the latest analysed games, oldest first. */
export function recentAccuracy(db: Db, databaseId: string, player: string) {
	const rows = db
		.select({
			id: game.id,
			white: game.white,
			black: game.black,
			playedAt: game.playedAt,
			accuracyWhite: analysis.accuracyWhite,
			accuracyBlack: analysis.accuracyBlack
		})
		.from(databaseGame)
		.innerJoin(game, eq(game.id, databaseGame.gameId))
		.innerJoin(analysis, and(eq(analysis.gameId, game.id), eq(analysis.status, 'done')))
		.where(eq(databaseGame.databaseId, databaseId))
		.orderBy(newest, desc(analysis.createdAt))
		// A game can have an analysis for each engine; its latest counts.
		.limit(RECENT * 4)
		.all();
	const games = new Map<
		string,
		{ id: string; opponent: string; playedAt: Date | null; accuracy: number }
	>();
	for (const g of rows) {
		const side = playerSide(g, player);
		const accuracy = side === 'white' ? g.accuracyWhite : g.accuracyBlack;
		if (accuracy === null || games.has(g.id)) continue;
		const opponent = side === 'white' ? g.black : g.white;
		games.set(g.id, { id: g.id, opponent, playedAt: g.playedAt, accuracy });
	}
	return [...games.values()].slice(0, RECENT).reverse();
}

/** The openings the player's finished games had most, with the share of points they won. */
export function scoreByOpening(db: Db, databaseId: string, player: string) {
	const games = db
		.select({
			id: game.id,
			white: game.white,
			black: game.black,
			result: game.result
		})
		.from(databaseGame)
		.innerJoin(game, eq(game.id, databaseGame.gameId))
		.where(eq(databaseGame.databaseId, databaseId))
		.all();
	const names = openings(
		db,
		games.map((g) => g.id)
	);
	const scores = new Map<string, { name: string; games: number; points: number }>();
	for (const g of games) {
		const name = names.get(g.id);
		const result = resultFor(g.result, playerSide(g, player));
		if (!name || !result) continue;
		const s = scores.get(name) ?? { name, games: 0, points: 0 };
		s.games++;
		s.points += { won: 1, drawn: 0.5, lost: 0 }[result];
		scores.set(name, s);
	}
	return [...scores.values()]
		.sort((a, b) => b.games - a.games || a.name.localeCompare(b.name))
		.slice(0, OPENINGS)
		.map(({ name, games, points }) => ({ name, games, score: (100 * points) / games }));
}
