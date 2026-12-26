import { asc, eq } from 'drizzle-orm';
import { openingFen, type Tree } from '../tree';
import { deckStats, startOfDay, syncCards } from './cards';
import type { Db } from './db/open';
import { deck, type Deck } from './db/schema';

export type Color = Deck['color'];

export const isColor = (value: unknown): value is Color => value === 'white' || value === 'black';

/** Every deck with its practice stats. */
export function listDecks(db: Db, now = new Date()) {
	return db
		.select()
		.from(deck)
		.orderBy(asc(deck.name))
		.all()
		.map((d) => ({
			id: d.id,
			name: d.name,
			color: d.color,
			passedToday: d.passedAt !== null && d.passedAt >= startOfDay(now),
			...deckStats(db, d, now)
		}));
}

/** The deck the Decks page opens on when none is asked for: the first in its list. */
export const firstDeck = (db: Db): Deck | undefined =>
	db.select().from(deck).orderBy(asc(deck.name)).limit(1).get();

/** Every deck as the Decks page lists it, with a position from its main line as its picture. */
export const listDecksWithPictures = (db: Db, now = new Date()) =>
	listDecks(db, now).map((d) => ({ ...d, picture: openingFen(getDeck(db, d.id)!.tree) }));

export const getDeck = (db: Db, id: string): Deck | undefined =>
	db.select().from(deck).where(eq(deck.id, id)).get();

export function createDeck(db: Db, name: string, color: Color, tree: Tree = { children: [] }) {
	const created = db.insert(deck).values({ name, color, tree }).returning().get();
	syncCards(db, created);
	return created;
}

export const renameDeck = (db: Db, id: string, name: string) =>
	db.update(deck).set({ name }).where(eq(deck.id, id)).run();

export const setNewPerDay = (db: Db, id: string, newPerDay: number) =>
	db.update(deck).set({ newPerDay }).where(eq(deck.id, id)).run();

/** Leaves practicing a deck for another day; its cards stay due. */
export const passDeck = (db: Db, id: string, now = new Date()) =>
	db.update(deck).set({ passedAt: now }).where(eq(deck.id, id)).run();

export function saveTree(db: Db, id: string, tree: Tree) {
	const saved = db.update(deck).set({ tree }).where(eq(deck.id, id)).returning().get();
	if (saved) syncCards(db, saved);
}

export const deleteDeck = (db: Db, id: string) => db.delete(deck).where(eq(deck.id, id)).run();
