import { queuedCount } from '#lib/server/analyses.js';
import { db } from '#lib/server/db/index.js';
import { inboxCount } from '#lib/server/inbox.js';
import { getSetting } from '#lib/server/settings.js';
import type { LayoutServerLoad } from './$types';

/** Counts for the icons, of analyses waiting and of what's in the Inbox; and board settings. */
export const load: LayoutServerLoad = () => ({
	queued: queuedCount(),
	inbox: inboxCount(db()),
	coordinates: getSetting(db(), 'boardCoordinates')
});
