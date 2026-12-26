import { queuedCount } from '#lib/server/analyses.js';
import { listDatabases } from '#lib/server/databases.js';
import { db } from '#lib/server/db/index.js';
import { listDecks } from '#lib/server/decks.js';
import { inboxCount } from '#lib/server/inbox.js';
import { getSetting } from '#lib/server/settings.js';
import { SIDEBAR_COOKIE } from '#lib/sidebar.js';
import type { LayoutServerLoad } from './$types';

/** What the sidebar shows, and board settings. */
export const load: LayoutServerLoad = ({ url, cookies }) => {
	// Reading the path makes this run again on every navigation, so the counts stay fresh.
	void url.pathname;
	return {
		collapsed: cookies.get(SIDEBAR_COOKIE) === 'collapsed',
		inbox: inboxCount(db()),
		/** Moves to practice today, in every deck. */
		practice: listDecks(db()).reduce((n, d) => n + d.due + d.newToday, 0),
		databases: listDatabases(db()).map(({ id, name, games }) => ({ id, name, games })),
		queued: queuedCount(),
		coordinates: getSetting(db(), 'boardCoordinates')
	};
};
