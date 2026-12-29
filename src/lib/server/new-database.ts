import { createDatabase, listDatabases, MONTH, monthOf } from './databases';
import type { Db } from './db/open';
import { searchEngine } from './engine-refs';
import { isSourceId, source } from './sources';
import { SourceError } from './sources/source';
import { requestSync } from './syncs';

/** A database as you ask for it, not checked yet. */
export interface DatabaseRequest {
	source: unknown;
	username: string;
	/** The username when empty. */
	name?: string;
	/** Whether the player is you; if not said, the first database is most likely your own. */
	mine?: boolean;
	/** All of them if not said. */
	timeClasses?: unknown[];
	/** The months to import, `YYYY-MM`: from the player's first and up to this one, if not said. */
	since?: string;
	until?: string;
	autoSync: boolean;
	/** What to do with games later syncs add, and the engine for it. */
	autoAnalyze: boolean;
	autoReview: boolean;
	engine?: string;
}

/** Before any source's first game: imports them all. */
const EVER = '1970-01';

/** Whether a new database is most likely of your own games. */
export const likelyMine = (db: Db) => !listDatabases(db).some((d) => d.mine);

/** Creates a database and starts importing its games, or says what's wrong with what was asked. */
export async function addDatabase(
	db: Db,
	r: DatabaseRequest
): Promise<{ id: string; error?: undefined } | { error: string }> {
	const since = r.since || EVER;
	const until = r.until || monthOf(new Date());
	if (!isSourceId(r.source)) return { error: 'Pick where the games come from.' };
	if (!/^[\w-]{1,50}$/.test(r.username)) return { error: 'Enter a username.' };
	const timeClasses = source(r.source).timeClasses.filter(
		(c) => r.timeClasses?.includes(c) ?? true
	);
	if (timeClasses.length === 0) return { error: 'Pick at least one time control.' };
	if (!MONTH.test(since) || !MONTH.test(until)) return { error: 'Pick the months to import.' };
	if (since > until) return { error: 'The first month is after the last.' };
	const automatic = r.autoAnalyze || r.autoReview;
	if (automatic && !(await searchEngine(r.engine))) {
		return { error: 'Pick an installed engine for new games.' };
	}
	try {
		const { id } = await createDatabase(db, {
			name: r.name || r.username,
			source: r.source,
			username: r.username,
			mine: r.mine ?? likelyMine(db),
			timeClasses,
			since,
			autoSync: r.autoSync,
			analysisEngine: automatic ? r.engine : undefined,
			autoAnalyze: r.autoAnalyze,
			autoReview: r.autoReview
		});
		requestSync(db, id, until);
		return { id };
	} catch (e) {
		if (e instanceof SourceError) return { error: e.message };
		throw e;
	}
}
