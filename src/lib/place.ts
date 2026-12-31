/*
 * Where you were before opening a review, for a finished one's back button to lead to. It's kept
 * for the tab, so a reload in the middle of a review doesn't lose it.
 */

import { resolve } from '$app/paths';

const KEY = 'place';
/** The last database you were on, as you had it: how far down its games, and what they're narrowed to. */
const DATABASE_KEY = 'database';
const DATABASE = /^\/databases\/(?!new$)[^/]+$/;

/** Remembers a page you're on, unless it's a review itself. */
export function remember(url: Pick<URL, 'pathname' | 'search'>) {
	if (/^\/review\//.test(url.pathname)) return;
	try {
		sessionStorage.setItem(KEY, url.pathname + url.search);
		if (DATABASE.test(url.pathname)) {
			sessionStorage.setItem(DATABASE_KEY, url.pathname + url.search);
		}
	} catch {
		// Storage can be blocked; it leads to its database's reviews then.
	}
}

/** The last page that wasn't a review; none when a review was the first one opened. */
export function lastPlace(): string | undefined {
	try {
		return sessionStorage.getItem(KEY) ?? undefined;
	} catch {
		return undefined;
	}
}

/** A place, at a game's row when it's a database, which lists them. */
export const atGame = (place: string, gameId: string) =>
	DATABASE.test(place.split('?')[0]) ? `${place}#game-${gameId}` : place;

/** A database as you left it, at a game's row; from its top when you weren't on it. */
export function databaseHref(id: string, gameId: string): string {
	const href = resolve('/databases/[id]', { id });
	try {
		const left = sessionStorage.getItem(DATABASE_KEY);
		if (left?.split('?')[0] === href) return atGame(left, gameId);
	} catch {
		// Storage can be blocked.
	}
	return href;
}

/** Where a database's finished reviews are listed. */
export const reviewsHref = (databaseId: string | undefined) =>
	databaseId
		? `${resolve('/databases/[id]', { id: databaseId })}?list=reviews`
		: resolve('/databases');

/** What a back button to a page calls it. */
export function placeName(path: string): string {
	const { pathname, searchParams } = new URL(path, 'http://localhost');
	if (pathname === '/') return 'Home';
	if (/^\/databases\/[^/]+\/games\//.test(pathname)) return 'Game';
	if (DATABASE.test(pathname)) {
		return searchParams.get('list') === 'reviews' ? 'Reviews' : 'Database';
	}
	return { '/inbox': 'Inbox', '/databases': 'Databases' }[pathname] ?? 'Back';
}
