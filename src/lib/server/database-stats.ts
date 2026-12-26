import { and, desc, eq, gte, inArray, sql } from 'drizzle-orm';
import { STATS_RANGES, type StatsRange } from '../accuracy';
import { lastPosition } from '../games';
import { resultFor, timeClass, type GameResult, type TimeClass } from '../targets';
import type { Db } from './db/open';
import { analysis, databaseGame, game } from './db/schema';
import { playerSide } from './games';
import { openingOf } from './openings';

/*
 * What a database's page says about its games together: rating and accuracy over time, results,
 * and wins by opening.
 */

/** How many of the latest games stats cover, when no time is asked for. */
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

/** Keeps to games played in a range's time; the latest games are for the query to count. */
function within(range: StatsRange, now: Date) {
	const days = STATS_RANGES.find((r) => r.id === range)?.days;
	return days ? gte(playedAt, now.getTime() - days * DAY_MS) : undefined;
}

/** The player's accuracy in the analysed games of a range, the latest 30 or a time, oldest first. */
export function accuracyOver(
	db: Db,
	databaseId: string,
	player: string,
	range: StatsRange = 'latest',
	now = new Date()
) {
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
		.where(and(eq(databaseGame.databaseId, databaseId), within(range, now)))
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

/** The openings the player's finished games of a range had most, with the share of them they won. */
export function winsByOpening(
	db: Db,
	databaseId: string,
	player: string,
	range: StatsRange = 'all',
	now = new Date()
) {
	const games = db
		.select({
			id: game.id,
			white: game.white,
			black: game.black,
			result: game.result
		})
		.from(databaseGame)
		.innerJoin(game, eq(game.id, databaseGame.gameId))
		.where(and(eq(databaseGame.databaseId, databaseId), within(range, now)))
		.orderBy(desc(playedAt))
		.all();
	const names = openings(
		db,
		games.map((g) => g.id)
	);
	let counted = 0;
	const byName = new Map<string, { name: string; games: number; wins: number }>();
	for (const g of games) {
		const name = names.get(g.id);
		const result = resultFor(g.result, playerSide(g, player));
		if (!name || !result) continue;
		if (range === 'latest' && counted++ === RECENT) break;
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

/** One speed's rating: a point for each day played, with the rating the day ended on. */
export interface Rating {
	speed: TimeClass;
	games: number;
	now: number;
	best: number;
	days: { at: Date; rating: number }[];
}

/** The player's rating over time at each speed, the one played most first. */
export function ratingsOver(db: Db, databaseId: string, player: string): Rating[] {
	const games = db
		.select({
			white: game.white,
			black: game.black,
			whiteElo: game.whiteElo,
			blackElo: game.blackElo,
			timeControl: game.timeControl,
			playedAt: game.playedAt
		})
		.from(databaseGame)
		.innerJoin(game, eq(game.id, databaseGame.gameId))
		.where(eq(databaseGame.databaseId, databaseId))
		.orderBy(game.playedAt)
		.all();
	const ratings = new Map<TimeClass, Rating>();
	for (const g of games) {
		const speed = timeClass(g.timeControl);
		const rating = playerSide(g, player) === 'white' ? g.whiteElo : g.blackElo;
		if (!speed || !rating || !g.playedAt) continue;
		const r = ratings.get(speed) ?? { speed, games: 0, now: rating, best: rating, days: [] };
		ratings.set(speed, r);
		r.games++;
		r.now = rating;
		r.best = Math.max(r.best, rating);
		const last = r.days.at(-1);
		if (last?.at.toDateString() === g.playedAt.toDateString()) r.days.pop();
		r.days.push({ at: g.playedAt, rating });
	}
	return [...ratings.values()].sort((a, b) => b.games - a.games);
}

/** How the player's finished games went, in all and with each color, and the best player beaten. */
export function resultsOf(db: Db, databaseId: string, player: string) {
	const games = db
		.select({
			id: game.id,
			white: game.white,
			black: game.black,
			whiteElo: game.whiteElo,
			blackElo: game.blackElo,
			result: game.result
		})
		.from(databaseGame)
		.innerJoin(game, eq(game.id, databaseGame.gameId))
		.where(eq(databaseGame.databaseId, databaseId))
		.all();
	const none = (): Record<GameResult, number> => ({ won: 0, drawn: 0, lost: 0 });
	const sides = { white: none(), black: none() };
	let bestWin: { id: string; opponent: string; rating: number } | undefined;
	for (const g of games) {
		const side = playerSide(g, player);
		const result = resultFor(g.result, side);
		if (!result) continue;
		sides[side][result]++;
		const rating = side === 'white' ? g.blackElo : g.whiteElo;
		if (result === 'won' && rating && rating > (bestWin?.rating ?? 0)) {
			bestWin = { id: g.id, opponent: side === 'white' ? g.black : g.white, rating };
		}
	}
	const all = none();
	for (const k of ['won', 'drawn', 'lost'] as const) all[k] = sides.white[k] + sides.black[k];
	return { all, ...sides, bestWin };
}
