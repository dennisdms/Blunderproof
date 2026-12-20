import type { ServerInit } from '@sveltejs/kit/hooks';
import { resumeAnalyses } from '#lib/server/analyses.js';
import { syncAllCards } from '#lib/server/cards.js';
import { db } from '#lib/server/db/index.js';
import { analysisSetup } from '#lib/server/engine-refs.js';
import { startSyncing } from '#lib/server/syncs.js';

// Open the database at startup so migrations run before the first request,
// make sure decks created before practice cards existed have their cards, carry on with game
// analyses the last run didn't finish, and start syncing databases that sync automatically.
export const init: ServerInit = () => {
	syncAllCards(db());
	resumeAnalyses(db(), analysisSetup);
	startSyncing(db(), () => {});
};
