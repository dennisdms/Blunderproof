/*
 * Where you were before opening a review, for its Done button to lead back to. It's kept for the
 * tab, so a reload in the middle of a review doesn't lose it.
 */

import { resolve } from '$app/paths';

const KEY = 'place';

/** Remembers a page you're on, unless it's a review itself. */
export function remember(url: Pick<URL, 'pathname' | 'search'>) {
	if (/^\/review\//.test(url.pathname)) return;
	try {
		sessionStorage.setItem(KEY, url.pathname + url.search);
	} catch {
		// Storage can be blocked; Done leads to its database's reviews then.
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

/** Where a database's finished reviews are listed. */
export const reviewsHref = (databaseId: string | undefined) =>
	databaseId
		? `${resolve('/databases/[id]', { id: databaseId })}?list=reviews`
		: resolve('/databases');
