import { queuedCount } from '#lib/server/analyses.js';
import { db } from '#lib/server/db/index.js';
import { inboxCount } from '#lib/server/reviews.js';
import type { LayoutServerLoad } from './$types';

/** How many analyses are running or waiting, and games to review, for the icons. */
export const load: LayoutServerLoad = () => ({ queued: queuedCount(), inbox: inboxCount(db()) });
