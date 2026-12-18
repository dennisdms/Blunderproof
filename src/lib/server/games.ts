import { createHash } from 'node:crypto';
import { and, count, desc, eq, inArray, or, sql, type SQL } from 'drizzle-orm';
import type { Color } from 'chessops/types';
import { parseGames, type ParsedGame } from '../games';
import { yourNames } from './accounts';
import type { Db } from './db/open';
import { game, type GameRow } from './db/schema';

export const PAGE_SIZE = 100;

export interface GamesImported {
	imported: number;
	/** Games already there. */
	known: number;
	errors: string[];
}

/** Stores every readable game in PGN text, skipping ones already imported. */
export function importPgn(db: Db, text: string): GamesImported {
	const { games, errors } = parseGames(text);
	let imported = 0;
	for (const g of games) {
		const added = db
			.insert(game)
			.values({ ...fields(g), source: 'pgn', key: gameKey(g) })
			.onConflictDoNothing()
			.run();
		imported += added.changes;
	}
	return { imported, known: games.length - imported, errors };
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

/** The game's link where it has one, so the same game from a site and from its PGN is one game. */
export function gameKey(g: ParsedGame): string {
	if (g.link) return g.link;
	const played = [g.white, g.black, g.playedAt?.toISOString() ?? '', g.result, g.moves.join(' ')];
	return `pgn:${createHash('sha256').update(played.join('\n')).digest('hex')}`;
}

/** The side a game is seen from: the one chosen, else yours, else White. */
export function sideOf(g: Pick<GameRow, 'side' | 'white' | 'black'>, names: string[]): Color {
	if (g.side) return g.side;
	const white = names.includes(g.white.toLowerCase());
	const black = names.includes(g.black.toLowerCase());
	return black && !white ? 'black' : 'white';
}

export interface GameFilter {
	/** Only games you played. */
	mine?: boolean;
	/** Only games with a player whose name has this in it. */
	player?: string;
	page?: number;
}

/** Games newest first, a page at a time, each with the side it's seen from and whether it's yours. */
export function listGames(db: Db, filter: GameFilter = {}) {
	const names = yourNames(db);
	const where: SQL[] = [];
	if (filter.mine) {
		if (names.length === 0) return { games: [], total: 0 };
		where.push(
			or(inArray(sql`lower(${game.white})`, names), inArray(sql`lower(${game.black})`, names))!
		);
	}
	if (filter.player) {
		const pattern = `%${filter.player.replace(/[\\%_]/g, '\\$&')}%`;
		where.push(
			sql`(${game.white} like ${pattern} escape '\\' or ${game.black} like ${pattern} escape '\\')`
		);
	}
	const condition = where.length ? and(...where) : undefined;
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
			source: game.source,
			side: game.side
		})
		.from(game)
		.where(condition)
		.orderBy(desc(sql`coalesce(${game.playedAt}, ${game.createdAt} * 1000)`))
		.limit(PAGE_SIZE)
		.offset((page - 1) * PAGE_SIZE)
		.all();
	const total = db.select({ n: count() }).from(game).where(condition).get()?.n ?? 0;
	const mine = (name: string) => names.includes(name.toLowerCase());
	return {
		games: rows.map((g) => ({
			...g,
			side: sideOf(g, names),
			mine: mine(g.white) || mine(g.black)
		})),
		total
	};
}

export function getGame(db: Db, id: string) {
	const row = db.select().from(game).where(eq(game.id, id)).get();
	return row && { ...row, side: sideOf(row, yourNames(db)), sideChosen: row.side };
}

export const setSide = (db: Db, id: string, side: Color) =>
	db.update(game).set({ side }).where(eq(game.id, id)).run();
