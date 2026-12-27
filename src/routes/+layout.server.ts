import { listDatabases } from '#lib/server/databases.js';
import { db } from '#lib/server/db/index.js';
import { inboxCount } from '#lib/server/inbox.js';
import { jobCount } from '#lib/server/queue.js';
import { getSetting } from '#lib/server/settings.js';
import { parseSidebar, SIDEBAR_COOKIE } from '#lib/sidebar.js';
import type { LayoutServerLoad } from './$types';

/** What the sidebar shows, and board settings. */
export const load: LayoutServerLoad = ({ url, cookies }) => {
	// Reading the path makes this run again on every navigation, so the counts stay fresh.
	void url.pathname;
	return {
		sidebar: parseSidebar(cookies.get(SIDEBAR_COOKIE)),
		inbox: inboxCount(db()),
		databases: listDatabases(db()).map(({ id, name, games }) => ({ id, name, games })),
		jobs: jobCount(),
		coordinates: getSetting(db(), 'boardCoordinates')
	};
};
