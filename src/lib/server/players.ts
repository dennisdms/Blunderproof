import { asc, eq } from 'drizzle-orm';
import { parseGames } from '../games';
import { addAccount } from './accounts';
import type { Db } from './db/open';
import { player, type Player } from './db/schema';
import { storeGames } from './games';
import { site, type SiteId } from './sites';

export const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;

/** The month `date` falls in, as `YYYY-MM`. */
export const monthOf = (date: Date) => date.toISOString().slice(0, 7);

export const listPlayers = (db: Db): Player[] =>
	db.select().from(player).orderBy(asc(player.username)).all();

export const getPlayer = (db: Db, id: string) =>
	db.select().from(player).where(eq(player.id, id)).get();

export interface NewPlayer {
	site: SiteId;
	username: string;
	timeClasses: string[];
	/** The first month to import, `YYYY-MM`. */
	since: string;
	/** Also one of your accounts. */
	me: boolean;
}

/** Adds a player after checking the site knows them; the same player again is the one already added. */
export async function addPlayer(db: Db, p: NewPlayer): Promise<Player> {
	const known = listPlayers(db).find(
		(x) => x.site === p.site && x.username.toLowerCase() === p.username.toLowerCase()
	);
	await site(p.site).profile(p.username);
	if (p.me) addAccount(db, p.site, p.username);
	if (known) {
		return db
			.update(player)
			.set({ timeClasses: p.timeClasses, since: p.since, syncedThrough: null })
			.where(eq(player.id, known.id))
			.returning()
			.get();
	}
	const { site: siteId, username, timeClasses, since } = p;
	return db.insert(player).values({ site: siteId, username, timeClasses, since }).returning().get();
}

export const removePlayer = (db: Db, id: string) =>
	db.delete(player).where(eq(player.id, id)).run();

/**
 * The months to fetch for a player, oldest first: from the last one synced (it may have gained
 * games since), or the first one asked for, up to `until`.
 */
export async function monthsToSync(p: Player, until: string): Promise<string[]> {
	const from = p.syncedThrough ?? p.since;
	const months = await site(p.site).months(p.username);
	return months.filter((m) => m >= from && m <= until);
}

/** Fetches and stores a month of a player's games, in the time classes they're imported in. */
export async function syncMonth(db: Db, p: Player, month: string) {
	const games = (await site(p.site).games(p.username, month)).filter(
		(g) => g.standard && p.timeClasses.includes(g.timeClass)
	);
	const parsed = parseGames(games.map((g) => g.pgn).join('\n\n'));
	const stored = storeGames(db, parsed.games, { source: p.site, playerId: p.id });
	db.update(player)
		.set({
			syncedThrough: p.syncedThrough && p.syncedThrough > month ? p.syncedThrough : month,
			syncedAt: new Date()
		})
		.where(eq(player.id, p.id))
		.run();
	return { ...stored, errors: games.length ? parsed.errors : [] };
}
