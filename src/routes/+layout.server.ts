import { queuedCount } from '#lib/server/analyses.js';
import { db } from '#lib/server/db/index.js';
import { inboxCount } from '#lib/server/reviews.js';
import { getSetting } from '#lib/server/settings.js';
import type { LayoutServerLoad } from './$types';

/** How many analyses are running or waiting, and games to review, for the icons; and board settings. */
export const load: LayoutServerLoad = () => ({
	queued: queuedCount(),
	inbox: inboxCount(db()),
	coordinates: getSetting(db(), 'boardCoordinates')
});
