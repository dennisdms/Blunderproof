import { and, desc, eq, gte, inArray, sql } from 'drizzle-orm';
import { ACCURACY_RANGES, type AccuracyRange } from '../accuracy';
import { lastPosition } from '../games';
import { resultFor } from '../targets';
import type { Db } from './db/open';
import { analysis, databaseGame, game } from './db/schema';
import { playerSide } from './games';
import { openingOf } from './openings';

/* What a database's page says about its games together: accuracy over time and wins by opening. */

/** How many of the latest analysed games the accuracy covers, when no time is asked for. */
const RECENT = 30;
const DAY_MS = 86_400_000;
const OPENINGS = 5;

const playedAt = sql`coalesce(${game.playedAt}, ${game.createdAt} * 1000)`;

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

/** Games with a picture of how each ended up. */
export function withBoards<T extends { gameId: string }>(db: Db, games: T[]) {
	const boards = finalPositions(
		db,
		games.map((g) => g.gameId)
	);
	return games.map((g) => ({ ...g, ...boards.get(g.gameId)! }));
}

/** Each game's opening by its family, e.g. "Sicilian Defense" for any line of it. */
const openings = remembered((moves) => openingOf(moves).opening?.name.split(':')[0]);

/** The player's accuracy in the analysed games of a range, the latest 30 or a time, oldest first. */
export function accuracyOver(
	db: Db,
	databaseId: string,
	player: string,
	range: AccuracyRange = 'latest',
	now = new Date()
) {
	const days = ACCURACY_RANGES.find((r) => r.id === range)?.days;
	const query = db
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
		.where(
			and(
				eq(databaseGame.databaseId, databaseId),
				days ? gte(playedAt, now.getTime() - days * DAY_MS) : undefined
			)
		)
		// A game can have an analysis for each engine; its latest counts.
		.orderBy(desc(playedAt), desc(analysis.createdAt));
	const rows = range === 'latest' ? query.limit(RECENT * 4).all() : query.all();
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
	const all = [...games.values()];
	return (range === 'latest' ? all.slice(0, RECENT) : all).reverse();
}

/** The openings the player's finished games had most, with the share of them they won. */
export function winsByOpening(db: Db, databaseId: string, player: string) {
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
	const byName = new Map<string, { name: string; games: number; wins: number }>();
	for (const g of games) {
		const name = names.get(g.id);
		const result = resultFor(g.result, playerSide(g, player));
		if (!name || !result) continue;
		const o = byName.get(name) ?? { name, games: 0, wins: 0 };
		o.games++;
		if (result === 'won') o.wins++;
		byName.set(name, o);
	}
	return [...byName.values()]
		.sort((a, b) => b.games - a.games || a.name.localeCompare(b.name))
		.slice(0, OPENINGS)
		.map(({ name, games, wins }) => ({ name, games, won: (100 * wins) / games }));
}
