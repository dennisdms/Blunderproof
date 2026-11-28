import type { ServerInit } from '@sveltejs/kit/hooks';
import { syncAllCards } from '#lib/server/cards.js';
import { db } from '#lib/server/db/index.js';

// Open the database at startup so migrations run before the first request,
// then make sure decks created before practice cards existed have their cards.
export const init: ServerInit = () => {
	syncAllCards(db());
};
