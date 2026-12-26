import { db } from '#lib/server/db/index.js';
import { listDecksWithPictures } from '#lib/server/decks.js';
import type { LayoutServerLoad } from './$types';

export const load: LayoutServerLoad = ({ url }) => {
	// Reading the path makes this run again on every navigation, so the counts stay fresh.
	void url.pathname;
	return { decks: listDecksWithPictures(db()) };
};
