import { eq } from 'drizzle-orm';
import type { Db } from './db/open';
import { database } from './db/schema';
import { getDatabase, monthOf, monthsToSync, setAutoSync, syncMonth } from './databases';

/*
 * Syncing databases on the server, one at a time so a source gets one request at a time: when
 * asked, and every hour for databases that sync automatically. What a sync is doing and how the
 * last one went are kept in memory for the pages to show.
 */

export const SYNC_EVERY_MS = 60 * 60 * 1000;
const FIRST_SYNC_AFTER_MS = 10 * 1000;

export interface SyncProgress {
	/** The month being fetched, as `YYYY-MM`; undefined while asking which months to fetch. */
	month?: string;
	done: number;
	total: number;
	imported: number;
	known: number;
}

export interface SyncResult {
	imported: number;
	known: number;
	months: number;
	error?: string;
	at: Date;
}

/** Hears of games a sync added to a database; `initial` for its first import. */
export type OnImported = (databaseId: string, gameIds: string[], initial: boolean) => void;

interface Request {
	id: string;
	/** The last month to fetch, `YYYY-MM`; this month when not given. */
	until?: string;
}

const queue: Request[] = [];
let running: { id: string; progress: SyncProgress } | undefined;
const results = new Map<string, SyncResult>();
let working = false;
let onImported: OnImported = () => {};

/** Where a database's sync is at: running, waiting, or how the last one this run went. */
export function syncStatus(id: string) {
	return {
		running: running?.id === id ? running.progress : undefined,
		queued: queue.some((r) => r.id === id),
		last: results.get(id)
	};
}

/** The sync running now and the databases waiting, for the list of jobs. */
export const syncQueue = () => ({ running, waiting: queue.map((r) => r.id) });

/** Syncs a database soon, unless it's syncing or waiting to already. */
export function requestSync(db: Db, id: string, until?: string) {
	if (running?.id === id || queue.some((r) => r.id === id)) return;
	queue.push({ id, until });
	void work(db);
}

/** Sets whether a database syncs by itself every hour; turned on, it starts with a sync now. */
export function setAutomaticSync(db: Db, id: string, on: boolean) {
	setAutoSync(db, id, on);
	if (on) requestSync(db, id);
}

async function work(db: Db) {
	if (working) return;
	working = true;
	try {
		for (let r = queue.shift(); r; r = queue.shift()) await sync(db, r);
	} finally {
		working = false;
	}
}

async function sync(db: Db, { id, until }: Request) {
	let d = getDatabase(db, id);
	if (!d) return;
	// The first import is the database's backlog, not new games.
	const initial = d.syncedThrough === null && d.syncedAt === null;
	const progress: SyncProgress = { done: 0, total: 0, imported: 0, known: 0 };
	running = { id, progress };
	let months: string[] = [];
	try {
		months = await monthsToSync(d, until ?? monthOf(new Date()));
		progress.total = months.length;
		for (const month of months) {
			progress.month = month;
			d = getDatabase(db, id);
			if (!d) return; // Deleted meanwhile.
			const r = await syncMonth(db, d, month);
			progress.imported += r.imported;
			progress.known += r.known;
			progress.done++;
			if (r.added.length) onImported(id, r.added, initial);
		}
		db.update(database)
			.set({ syncedAt: new Date(), syncError: null, syncErrorAt: null })
			.where(eq(database.id, id))
			.run();
		results.set(id, { ...progress, months: months.length, at: new Date() });
	} catch (e) {
		const error = (e as Error).message;
		db.update(database)
			.set({ syncError: error, syncErrorAt: new Date() })
			.where(eq(database.id, id))
			.run();
		results.set(id, { ...progress, months: months.length, error, at: new Date() });
	} finally {
		running = undefined;
	}
}

/** Queues every database that syncs automatically. */
export function syncAutomatic(db: Db) {
	for (const d of db
		.select({ id: database.id })
		.from(database)
		.where(eq(database.autoSync, true))
		.all()) {
		requestSync(db, d.id);
	}
}

let timer: ReturnType<typeof setInterval> | undefined;
let next: Date | undefined;

/** When automatic databases sync next, for the pages to show. */
export const nextSync = () => next;

/** Syncs automatic databases shortly after the server starts, then every hour; `imported` hears of new games. */
export function startSyncing(db: Db, imported: OnImported) {
	onImported = imported;
	if (timer) return;
	const run = () => {
		next = new Date(Date.now() + SYNC_EVERY_MS);
		syncAutomatic(db);
	};
	next = new Date(Date.now() + FIRST_SYNC_AFTER_MS);
	// Neither timer keeps the server running once it's asked to stop.
	setTimeout(() => {
		run();
		timer = setInterval(run, SYNC_EVERY_MS).unref();
	}, FIRST_SYNC_AFTER_MS).unref();
}
