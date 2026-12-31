/*
 * The pages you came through in this tab, so a back button can go back as the browser does, to a
 * page as you left it, and knows when there's none to go back to. The browser won't tell: what's
 * before a page may be another site. So each entry in its history is marked with its place in the
 * trail as it's written, and the addresses are kept for the tab, for a reload.
 */

/* eslint-disable svelte/prefer-svelte-reactivity -- these addresses don't change */
import { goto, invalidateAll, snapshot } from '$app/navigation';
import type { SubmitFunction } from '$app/forms';

const KEY = 'trail';

/** The addresses you came through, up to and past the page you're on, which is `at`. */
export interface Trail {
	urls: string[];
	at: number;
}

/** A new page after the one you're on, in place of any you had gone back from. */
export const push = ({ urls, at }: Trail, url: string): Trail => ({
	urls: [...urls.slice(0, at + 1), url],
	at: at + 1
});

/** Another page in place of the one you're on. */
export const replace = ({ urls, at }: Trail, url: string): Trail => ({
	urls: urls.with(at, url),
	at
});

/** The trail as it was kept, at the place a page's entry is marked with; a new one without. */
export function resume(kept: string | null, at: unknown, url: string): Trail {
	if (typeof at !== 'number') return { urls: [url], at: 0 };
	let urls: string[] = [];
	try {
		urls = JSON.parse(kept ?? '[]') as string[];
	} catch {
		// Then where you came from isn't known.
	}
	// A page before this one that isn't known stays empty, and isn't gone back to.
	const length = Math.max(urls.length, at + 1);
	return { urls: Array.from({ length }, (_, i) => (i === at ? url : (urls[i] ?? ''))), at };
}

let trail: Trail = { urls: [], at: 0 };
/** The page before this one, once the page has loaded. */
let before = $state.raw<string>();
let arrive: (() => void) | undefined;
/** Whether you've gone back or forward since the app loaded. */
let moved = false;

function keep(next: Trail) {
	trail = next;
	try {
		sessionStorage.setItem(KEY, JSON.stringify(trail.urls));
	} catch {
		// Storage can be blocked; a reload forgets the trail then.
	}
}

const marked = (state: unknown): unknown => (state as Record<string, unknown> | null)?.[KEY];

/** Follows the browser's history, from before the router first writes to it. */
export function follow() {
	let kept: string | null = null;
	try {
		kept = sessionStorage.getItem(KEY);
	} catch {
		// Storage can be blocked.
	}
	keep(resume(kept, marked(history.state), location.href));

	const pushState = history.pushState.bind(history);
	const replaceState = history.replaceState.bind(history);
	const address = (url?: string | URL | null) => new URL(url || location.href, location.href).href;
	history.pushState = (state, unused, url) => {
		const next = push(trail, address(url));
		pushState({ ...state, [KEY]: next.at }, unused, url);
		keep(next);
	};
	history.replaceState = (state, unused, url) => {
		const next = replace(trail, address(url));
		replaceState({ ...state, [KEY]: next.at }, unused, url);
		keep(next);
	};
	addEventListener('popstate', (e) => {
		moved = true;
		const at = marked(e.state);
		// Without a mark it's a new entry, from a link to a place on the page.
		if (typeof at === 'number') keep(resume(JSON.stringify(trail.urls), at, location.href));
		else keep(push(trail, location.href));
	});
}

/** Has back buttons lead to the page before the one that has just opened. */
export function arrived() {
	before = trail.urls[trail.at - 1] || undefined;
	arrive?.();
	arrive = undefined;
}

/** The page before this one; none when this was the first one opened. */
export const previous = (): URL | undefined => (before ? new URL(before) : undefined);

/** Goes back to the page before, as you left it. */
export function goBack(): Promise<void> {
	return new Promise((resolve) => {
		arrive = resolve;
		history.back();
	});
}

/**
 * Keeps what's open on a page, like the position on its board, for when you come back to it. A
 * reload starts the page afresh, as side lines aren't saved.
 */
export function asLeft<T>(id: string, capture: () => T, restore: (left: T) => void) {
	snapshot({
		id,
		capture,
		restore: (left) => {
			if (moved) restore(left);
		}
	});
}

const plain = (e: MouseEvent) =>
	e.button === 0 && !(e.metaKey || e.ctrlKey || e.shiftKey || e.altKey);

/** For a link that leads back: goes to the page before, if there is one. */
export function backOnClick(e: MouseEvent) {
	if (!plain(e) || !previous()) return;
	e.preventDefault();
	void goBack();
}

/** For a link to where you may have come from: goes back to it then, rather than on to it anew. */
export function returnOnClick(e: MouseEvent & { currentTarget: HTMLAnchorElement }) {
	if (previous()?.pathname === e.currentTarget.pathname) backOnClick(e);
}

/**
 * Leaves a page that's done with, like a form that's sent or a deck that's deleted, so that going
 * back doesn't lead to it: back to where it leads if you came from there, else on to that in its place.
 */
export async function leaveFor(url: string) {
	const to = new URL(url, location.href);
	if (to.href !== location.href && previous()?.pathname === to.pathname) {
		await goBack();
		await invalidateAll();
	} else {
		// eslint-disable-next-line svelte/no-navigation-without-resolve -- callers pass a resolved one
		await goto(to, { replace: true, refreshAll: true });
	}
}

/** For a form whose page is done with once it's sent. */
export const leaving: SubmitFunction =
	() =>
	({ result, update }) =>
		result.type === 'redirect' ? leaveFor(result.location) : update();
