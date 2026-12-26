import { and, eq, lte, min, ne } from 'drizzle-orm';
import type { GameFilter } from '../game-filter';
import { State } from '../srs';
import type { Db } from './db/open';
import { card } from './db/schema';
import { listDecks } from './decks';
import { inboxCount as reviewCount, listInbox } from './reviews';

/**
 * Decks with practice to do today, cards due or new ones in today's allowance, but not those
 * you've passed on today.
 */
function dueDecks(db: Db, now: Date) {
	return listDecks(db, now).filter((d) => !d.passedToday && (d.due > 0 || d.newToday > 0));
}

/** When a deck's oldest due card fell due; a deck with only new cards is due from today. */
function dueSince(db: Db, deckId: string, now: Date) {
	const row = db
		.select({ at: min(card.due) })
		.from(card)
		.where(and(eq(card.deckId, deckId), ne(card.state, State.New), lte(card.due, now)))
		.get();
	const today = new Date(now);
	today.setHours(0, 0, 0, 0);
	return row?.at ?? today;
}

/**
 * Everything waiting for you, newest first: decks to practice and games to review. A filter is
 * about games, so filtering leaves the decks out.
 */
export function listInboxItems(db: Db, filter: GameFilter = {}, now = new Date()) {
	const filtered = Boolean(filter.timeClass || filter.result);
	const decks = filtered
		? []
		: dueDecks(db, now).map((deck) => ({
				kind: 'deck' as const,
				at: dueSince(db, deck.id, now),
				deck
			}));
	const games = listInbox(db, filter, now).map((game) => ({
		kind: 'game' as const,
		at: game.playedAt ?? game.addedAt,
		game
	}));
	return [...decks, ...games].sort((a, b) => b.at.getTime() - a.at.getTime());
}

export type InboxItem = ReturnType<typeof listInboxItems>[number];

/** How many decks and games are waiting, for the Inbox's icon. */
export const inboxCount = (db: Db, now = new Date()) =>
	dueDecks(db, now).length + reviewCount(db, now);
