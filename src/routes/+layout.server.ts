import { queuedCount } from '#lib/server/analyses.js';
import type { LayoutServerLoad } from './$types';

/** How many analyses are running or waiting, for the Queue icon. */
export const load: LayoutServerLoad = () => ({ queued: queuedCount() });
