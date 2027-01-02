import { Chess } from 'chessops/chess';
import { parseSan } from 'chessops/san';
import { and, desc, eq, gte, inArray, sql } from 'drizzle-orm';
import { STATS_RANGES, type StatsRange } from '../accuracy';
import { lastPosition } from '../games';
import { resultFor, timeClass, type GameResult, type TimeClass } from '../targets';
import { calendarOf, countDays, daysAgo } from './days';
import type { Db } from './db/open';
import { analysis, databaseGame, game } from './db/schema';
import { gamesOf, playerSide } from './games';
import { openingAt } from './openings';

/*
 * What a database's page says about its games together: rating and accuracy over time, results,
 * the openings they play, and simple numbers.
 */

/** How many of the latest games stats cover, when no time is asked for. */
export const RECENT = 30;
/** How many weeks activity covers, this one included: a year, from a Monday. */
export const ACTIVITY_WEEKS = 53;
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

/** How many moves deep openings are looked for, White's and Black's each counting. */
const OPENING_PLIES = 20;
/** How many openings stats list. */
const TOP_OPENINGS = 5;

/** The last opening each game reached, by name, e.g. "Sicilian Defense: Najdorf Variation, English Attack". */
export const openingNames = remembered((moves) => {
	const pos = Chess.default();
	let name: string | undefined;
	for (const san of moves.slice(0, OPENING_PLIES)) {
		const move = parseSan(pos, san);
		if (!move) break;
		pos.play(move);
		name = openingAt(pos)?.name ?? name;
	}
	return name;
});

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

/** The player's finished games of a range, latest first. */
function finishedGames(
	db: Db,
	databaseId: string,
	player: string,
	range: StatsRange,
	controls: string[] | undefined,
	now: Date
) {
	const games = db
		.select({
			id: game.id,
			white: game.white,
			black: game.black,
			whiteElo: game.whiteElo,
			blackElo: game.blackElo,
			result: game.result,
			timeControl: game.timeControl,
			/** Full moves, a last one by White alone included. */
			moves: sql<number>`(json_array_length(${game.moves}) + 1) / 2`,
			lastMove: sql<string | null>`json_extract(${game.moves}, '$[#-1]')`,
			/** The PGN's tags, without its moves. */
			tags: sql<string>`substr(${game.pgn}, 1, instr(${game.pgn}, char(10) || char(10)))`
		})
		.from(databaseGame)
		.innerJoin(game, eq(game.id, databaseGame.gameId))
		.where(and(gamesOf(databaseId, controls), within(range, now)))
		.orderBy(desc(playedAt))
		.all();
	const finished = games.flatMap((g) => {
		const side = playerSide(g, player);
		const result = resultFor(g.result, side);
		return result ? [{ ...g, side, result }] : [];
	});
	return range === 'latest' ? finished.slice(0, RECENT) : finished;
}

export interface Tally extends Record<GameResult, number> {
	games: number;
	/** The share of games won with each color, from 0 to 1, where there are any. */
	white?: number;
	black?: number;
}

export interface OpeningStats extends Tally {
	name: string;
	/** The same for each of its variations; those without a name have none. */
	variations: (Tally & { name?: string })[];
}

/** The openings the player's finished games of a range went into most, and how they went. */
export function openingsOf(
	db: Db,
	databaseId: string,
	player: string,
	range: StatsRange = 'all',
	controls?: string[],
	now = new Date()
): OpeningStats[] {
	const games = finishedGames(db, databaseId, player, range, controls, now);
	const names = openingNames(
		db,
		games.map((g) => g.id)
	);
	const named = games.flatMap((g) => {
		const [name, variation] = names.get(g.id)?.split(/[:,]\s+/) ?? [];
		return name ? [{ ...g, name, variation }] : [];
	});
	type Named = (typeof named)[number];
	const tally = (through: Named[]): Tally => {
		const count = (result: GameResult, of = through) =>
			of.filter((g) => g.result === result).length;
		const share = (side: Named['side']) => {
			const own = through.filter((g) => g.side === side);
			return own.length ? count('won', own) / own.length : undefined;
		};
		return {
			games: through.length,
			won: count('won'),
			drawn: count('drawn'),
			lost: count('lost'),
			white: share('white'),
			black: share('black')
		};
	};
	/** Grouped by a part of their name, the most played first. */
	const by = <K>(through: Named[], part: (g: Named) => K) =>
		[...Map.groupBy(through, part)].sort(([, a], [, b]) => b.length - a.length);
	return by(named, (g) => g.name)
		.slice(0, TOP_OPENINGS)
		.map(([name, own]) => ({
			name,
			...tally(own),
			variations: by(own, (g) => g.variation).map(([variation, through]) => ({
				name: variation,
				...tally(through)
			}))
		}));
}

/** How long a game took by its PGN's tags, in ms; not for daily games, which go on for days. */
function duration(tags: string, timeControl: string | null): number | undefined {
	if (timeClass(timeControl) === 'daily') return undefined;
	const tag = (name: string) => tags.match(new RegExp(`\\[${name} "([^"]*)"\\]`))?.[1];
	const at = (date: string, time: string) =>
		Date.parse(`${tag(date)?.replaceAll('.', '-')}T${tag(time)}Z`);
	const ms = at('EndDate', 'EndTime') - at('UTCDate', 'UTCTime');
	return ms >= 0 && ms < DAY_MS ? ms : undefined;
}

/** Simple numbers about the player's finished games of a range; nothing without any. */
export function numbersOf(
	db: Db,
	databaseId: string,
	player: string,
	range: StatsRange = 'all',
	controls?: string[],
	now = new Date()
) {
	const games = finishedGames(db, databaseId, player, range, controls, now);
	if (games.length === 0) return undefined;
	const won = games.filter((g) => g.result === 'won');
	const mates = won.filter((g) => g.lastMove?.endsWith('#'));
	const times = games.flatMap((g) => duration(g.tags, g.timeControl) ?? []);
	const beaten = won.flatMap((g) => (g.side === 'white' ? g.blackElo : g.whiteElo) ?? []);
	const sum = (all: number[]) => all.reduce((a, b) => a + b, 0);
	const most = (all: number[]) => all.reduce((a, b) => Math.max(a, b));
	let row = 0;
	let streak = 0;
	for (const g of games) {
		row = g.result === 'won' ? row + 1 : 0;
		streak = Math.max(streak, row);
	}
	return {
		averageMoves: sum(games.map((g) => g.moves)) / games.length,
		averageTime: times.length ? sum(times) / times.length : undefined,
		totalTime: times.length ? sum(times) : undefined,
		streak,
		checkmates: mates.length,
		fastestCheckmate: mates.length ? -most(mates.map((g) => -g.moves)) : undefined,
		longest: most(games.map((g) => g.moves)),
		highestBeaten: beaten.length ? most(beaten) : undefined
	};
}

/** How many games were played on each day of the last year; those without a date don't count. */
export function activityOver(db: Db, databaseId: string, controls?: string[], now = new Date()) {
	const games = db
		.select({ at: game.playedAt })
		.from(databaseGame)
		.innerJoin(game, eq(game.id, databaseGame.gameId))
		.where(and(gamesOf(databaseId, controls), gte(game.playedAt, daysAgo(now, ACTIVITY_WEEKS * 7))))
		.all();
	return calendarOf(countDays(games.map((g) => g.at!)), ACTIVITY_WEEKS, now);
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
