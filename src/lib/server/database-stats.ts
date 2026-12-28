import type { Color } from 'chessops/types';
import { and, desc, eq, gte, inArray, sql } from 'drizzle-orm';
import { STATS_RANGES, type StatsRange } from '../accuracy';
import { lastPosition } from '../games';
import { OPENING_PLIES, openingTree, type OpeningTree } from '../opening-tree';
import { resultFor, timeClass, type GameResult, type TimeClass } from '../targets';
import type { Db } from './db/open';
import { analysis, databaseGame, game } from './db/schema';
import { gamesOf, playerSide } from './games';
import { openingAt } from './openings';

/*
 * What a database's page says about its games together: rating and accuracy over time, results,
 * and the moves they open with.
 */

/** How many of the latest games stats cover, when no time is asked for. */
const RECENT = 30;
const DAY_MS = 86_400_000;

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

/** How each game opened, as far as the tree of openings goes. */
const firstMoves = remembered((moves) => moves.slice(0, OPENING_PLIES));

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
	controls?: string[],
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
		.where(and(gamesOf(databaseId, controls), within(range, now)))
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

/** What the player's finished games of a range opened with, as a tree of moves for each color. */
export function openingsOf(
	db: Db,
	databaseId: string,
	player: string,
	range: StatsRange = 'all',
	controls?: string[],
	now = new Date()
): Record<Color, OpeningTree> {
	const games = db
		.select({
			id: game.id,
			white: game.white,
			black: game.black,
			result: game.result
		})
		.from(databaseGame)
		.innerJoin(game, eq(game.id, databaseGame.gameId))
		.where(and(gamesOf(databaseId, controls), within(range, now)))
		.orderBy(desc(playedAt))
		.all();
	const moves = firstMoves(
		db,
		games.map((g) => g.id)
	);
	const finished = games.flatMap((g) => {
		const side = playerSide(g, player);
		const result = resultFor(g.result, side);
		const sans = moves.get(g.id);
		return result && sans?.length ? [{ side, result, sans }] : [];
	});
	const covered = range === 'latest' ? finished.slice(0, RECENT) : finished;
	const tree = (side: Color) =>
		openingTree(
			covered.filter((g) => g.side === side),
			(pos) => openingAt(pos)?.name
		);
	return { white: tree('white'), black: tree('black') };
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

/** How the player's finished games went, in all and with each color. */
export function resultsOf(db: Db, databaseId: string, player: string, controls?: string[]) {
	const games = db
		.select({
			white: game.white,
			black: game.black,
			result: game.result
		})
		.from(databaseGame)
		.innerJoin(game, eq(game.id, databaseGame.gameId))
		.where(gamesOf(databaseId, controls))
		.all();
	const none = (): Record<GameResult, number> => ({ won: 0, drawn: 0, lost: 0 });
	const sides = { white: none(), black: none() };
	for (const g of games) {
		const side = playerSide(g, player);
		const result = resultFor(g.result, side);
		if (result) sides[side][result]++;
	}
	const all = none();
	for (const k of ['won', 'drawn', 'lost'] as const) all[k] = sides.white[k] + sides.black[k];
	return { all, ...sides };
}
