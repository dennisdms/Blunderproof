import { asc, eq } from 'drizzle-orm';
import type { Db } from './db/open';
import { account, type Account } from './db/schema';

export type Site = Account['site'];

export const SITES: { id: Site; name: string }[] = [
	{ id: 'chesscom', name: 'Chess.com' },
	{ id: 'lichess', name: 'Lichess' },
	{ id: 'otb', name: 'Over the board' }
];

export const isSite = (value: unknown): value is Site => SITES.some((s) => s.id === value);

export const listAccounts = (db: Db): Account[] =>
	db.select().from(account).orderBy(asc(account.site), asc(account.name)).all();

/** Adds an account, unless you already have it (in any case). */
export function addAccount(db: Db, site: Site, name: string) {
	const same = listAccounts(db).some(
		(a) => a.site === site && a.name.toLowerCase() === name.toLowerCase()
	);
	if (!same) db.insert(account).values({ site, name }).run();
}

export const removeAccount = (db: Db, id: number) =>
	db.delete(account).where(eq(account.id, id)).run();

/** Your names on every site, lowercased: a game is yours when one of them played it. */
export const yourNames = (db: Db): string[] => [
	...new Set(listAccounts(db).map((a) => a.name.toLowerCase()))
];
