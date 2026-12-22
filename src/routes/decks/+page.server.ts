import { db } from '#lib/server/db/index.js';
import { listDecks } from '#lib/server/decks.js';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = () => ({ decks: listDecks(db()) });
