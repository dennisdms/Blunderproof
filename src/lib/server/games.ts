import { createHash } from 'node:crypto';
import { and, asc, count, desc, eq, gte, inArray, lt, sql } from 'drizzle-orm';
import type { Color } from 'chessops/types';
import type { ParsedGame } from '../games';
import { timeClass, type GameResult, type TimeClass } from '../targets';
import type { Db } from './db/open';
import { analysis, database, databaseGame, game, review, type GameRow } from './db/schema';

export const PAGE_SIZE = 25;

/** Stores games in a database; a game already stored elsewhere is added to it, not stored again. */
export function storeGames(
	db: Db,
	databaseId: string,
	games: ParsedGame[],
	source: GameRow['source']
) {
	/** Games new to the database. */
	const added: string[] = [];
	db.transaction((tx) => {
		for (const g of games) {
			const key = gameKey(g);
			tx.insert(game)
				.values({ ...fields(g), source, key })
				.onConflictDoNothing()
				.run();
			const stored = tx.select({ id: game.id }).from(game).where(eq(game.key, key)).get()!;
			const link = tx
				.insert(databaseGame)
				.values({ databaseId, gameId: stored.id })
				.onConflictDoNothing()
				.run();
			if (link.changes) added.push(stored.id);
		}
	});
	return { imported: added.length, known: games.length - added.length, added };
}

const fields = (g: ParsedGame) => ({
	white: g.white,
	black: g.black,
	whiteElo: g.whiteElo,
	blackElo: g.blackElo,
	result: g.result,
	timeControl: g.timeControl,
	playedAt: g.playedAt,
	moves: g.moves,
	clocks: g.clocks,
	pgn: g.pgn
});

/** The game's link where it has one, so the same game from two databases is one game. */
export function gameKey(g: ParsedGame): string {
	if (g.link) return g.link;
	const played = [g.white, g.black, g.playedAt?.toISOString() ?? '', g.result, g.moves.join(' ')];
	return `pgn:${createHash('sha256').update(played.join('\n')).digest('hex')}`;
}

/** The side a game's board is seen from: the one chosen, else the database player's. */
export const sideOf = (g: Pick<GameRow, 'side' | 'white' | 'black'>, player: string): Color =>
	g.side ?? playerSide(g, player);

/** The side a database's player had, however the board is turned; White if they didn't play. */
export function playerSide(g: Pick<GameRow, 'white' | 'black'>, player: string): Color {
	const name = player.toLowerCase();
	return g.black.toLowerCase() === name && g.white.toLowerCase() !== name ? 'black' : 'white';
}

/** The speeds a database has games at, the one with most first, each with its time controls. */
export function speedsOf(db: Db, databaseId: string) {
	const rows = db
		.select({ control: game.timeControl, games: count() })
		.from(databaseGame)
		.innerJoin(game, eq(game.id, databaseGame.gameId))
		.where(eq(databaseGame.databaseId, databaseId))
		.groupBy(game.timeControl)
		.all();
	const speeds = new Map<TimeClass, { speed: TimeClass; games: number; controls: string[] }>();
	for (const { control, games } of rows) {
		const speed = timeClass(control);
		if (!control || !speed) continue;
		const s = speeds.get(speed) ?? { speed, games: 0, controls: [] };
		speeds.set(speed, s);
		s.games += games;
		s.controls.push(control);
	}
	return [...speeds.values()].sort((a, b) => b.games - a.games);
}

/** A database's games, only those at the given time controls if there are any. */
export const gamesOf = (databaseId: string, controls?: string[]) =>
	and(eq(databaseGame.databaseId, databaseId), controls && inArray(game.timeControl, controls));

export interface GameFilter {
	/** Only games at these time controls. */
	controls?: string[];
	page?: number;
	/** How many pages to list from that one on, in one go. */
	pages?: number;
	/** Only those that went this way for the player. */
	result?: GameResult;
	/** Only those against someone with this in their name. */
	opponent?: string;
	/** Only those played from, and before, these times. */
	from?: Date;
	before?: Date;
	/** The engine whose analysis to show, when a game has several. */
	engine?: string | null;
}

/** What a filter asks of a database's games, `player` being whose results they are. */
function filtered(databaseId: string, player: string, f: GameFilter) {
	const name = player.toLowerCase();
	// As `playerSide` has it.
	const black = sql`(lower(${game.black}) = ${name} and lower(${game.white}) <> ${name})`;
	const result =
		f.result &&
		{
			won: sql`${game.result} = case when ${black} then '0-1' else '1-0' end`,
			lost: sql`${game.result} = case when ${black} then '1-0' else '0-1' end`,
			drawn: eq(game.result, '1/2-1/2')
		}[f.result];
	const opponent = sql`lower(case when ${black} then ${game.white} else ${game.black} end)`;
	return and(
		gamesOf(databaseId, f.controls),
		result,
		f.opponent ? sql`instr(${opponent}, ${f.opponent.toLowerCase()}) > 0` : undefined,
		f.from && gte(game.playedAt, f.from),
		f.before && lt(game.playedAt, f.before)
	);
}

/** A database's games newest first, a page at a time, each seen from its player's side. */
export function listGames(db: Db, databaseId: string, player: string, filter: GameFilter = {}) {
	const where = filtered(databaseId, player, filter);
	const page = Math.max(1, filter.page ?? 1);
	const rows = db
		.select({
			id: game.id,
			white: game.white,
			black: game.black,
			whiteElo: game.whiteElo,
			blackElo: game.blackElo,
			result: game.result,
			timeControl: game.timeControl,
			playedAt: game.playedAt,
			/** Full moves, a last one by White alone included. */
			moves: sql<number>`(json_array_length(${game.moves}) + 1) / 2`
		})
		.from(databaseGame)
		.innerJoin(game, eq(game.id, databaseGame.gameId))
		.where(where)
		.orderBy(desc(sql`coalesce(${game.playedAt}, ${game.createdAt} * 1000)`))
		.limit((filter.pages ?? 1) * PAGE_SIZE)
		.offset((page - 1) * PAGE_SIZE)
		.all();
	const total =
		db
			.select({ n: count() })
			.from(databaseGame)
			.innerJoin(game, eq(game.id, databaseGame.gameId))
			.where(where)
			.get()?.n ?? 0;
	const ids = rows.map((g) => g.id);
	const shown = analysesShown(db, ids, filter.engine);
	const reviews = reviewsShown(db, ids);
	return {
		games: rows.map((g) => {
			const a = shown.get(g.id);
			return {
				...g,
				side: playerSide(g, player),
				analysis: a && {
					status: a.status,
					white: a.accuracyWhite,
					black: a.accuracyBlack,
					/** The full move it's on: the first eval is of the position before any move. */
					move: Math.min(g.moves, Math.max(1, Math.ceil(a.evals / 2)))
				},
				review: reviews.get(g.id)
			};
		}),
		total
	};
}

/**
 * Each game's latest review: `preparing` while its analysis or lines are worked out. One whose
 * analysis failed or is gone is left out, as it has to be asked for again.
 */
function reviewsShown(db: Db, gameIds: string[]) {
	const rows = db
		.select({
			id: review.id,
			gameId: review.gameId,
			status: review.status,
			analysis: analysis.status
		})
		.from(review)
		.leftJoin(
			analysis,
			and(eq(analysis.gameId, review.gameId), eq(analysis.engineId, review.engineId))
		)
		.where(inArray(review.gameId, gameIds))
		.orderBy(asc(review.addedAt), asc(sql`${review}.rowid`))
		.all();
	const shown = new Map<string, { id: string; status: 'preparing' | 'inbox' | 'reviewed' }>();
	for (const { id, gameId, status, analysis } of rows) {
		if (status !== 'waiting') shown.set(gameId, { id, status });
		else if (analysis && analysis !== 'failed') shown.set(gameId, { id, status: 'preparing' });
		else shown.delete(gameId);
	}
	return shown;
}

/**
 * The analysis to show for each game: the one with `engine` if there is one, else the latest
 * finished one, else the latest.
 */
function analysesShown(db: Db, gameIds: string[], engine: string | null | undefined) {
	const rows = db
		.select({
			gameId: analysis.gameId,
			engineId: analysis.engineId,
			status: analysis.status,
			evals: sql<number>`json_array_length(${analysis.evals})`,
			accuracyWhite: analysis.accuracyWhite,
			accuracyBlack: analysis.accuracyBlack
		})
		.from(analysis)
		.where(inArray(analysis.gameId, gameIds))
		.orderBy(asc(analysis.createdAt))
		.all();
	const rank = (r: (typeof rows)[number]) =>
		r.engineId === engine ? 2 : r.status === 'done' ? 1 : 0;
	const shown = new Map<string, (typeof rows)[number]>();
	for (const r of rows) {
		const had = shown.get(r.gameId);
		if (!had || rank(r) >= rank(had)) shown.set(r.gameId, r);
	}
	return shown;
}

/** A game, seen from the side of `player`, the database's player it was opened from. */
export function getGame(db: Db, id: string, player: string) {
	const g = db.select().from(game).where(eq(game.id, id)).get();
	return g && { ...g, side: sideOf(g, player), link: g.key.startsWith('http') ? g.key : null };
}

/** The databases that have a game, your own first. */
export const databasesOf = (db: Db, gameId: string) =>
	db
		.select({ id: database.id, name: database.name, username: database.username })
		.from(databaseGame)
		.innerJoin(database, eq(database.id, databaseGame.databaseId))
		.where(eq(databaseGame.gameId, gameId))
		.orderBy(desc(database.mine), asc(database.createdAt))
		.all();

export const setSide = (db: Db, id: string, side: Color) =>
	db.update(game).set({ side }).where(eq(game.id, id)).run();

export const gameExists = (db: Db, id: string) =>
	Boolean(db.select({ id: game.id }).from(game).where(eq(game.id, id)).get());
