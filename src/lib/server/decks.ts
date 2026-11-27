import { asc, eq } from 'drizzle-orm';
import { deckPositions, type Tree } from '../tree';
import type { Db } from './db/open';
import { deck, type Deck } from './db/schema';

export type Color = Deck['color'];

export const isColor = (value: unknown): value is Color => value === 'white' || value === 'black';

/** Every deck with its position count. Due and unseen counts come from practice cards (#11). */
export function listDecks(db: Db) {
	return db
		.select()
		.from(deck)
		.orderBy(asc(deck.name))
		.all()
		.map((d) => {
			const positions = deckPositions(d.tree, d.color).length;
			return { id: d.id, name: d.name, color: d.color, positions, due: 0, unseen: positions };
		});
}

export const getDeck = (db: Db, id: string): Deck | undefined =>
	db.select().from(deck).where(eq(deck.id, id)).get();

export const createDeck = (db: Db, name: string, color: Color, tree: Tree = { children: [] }) =>
	db.insert(deck).values({ name, color, tree }).returning().get();

export const renameDeck = (db: Db, id: string, name: string) =>
	db.update(deck).set({ name }).where(eq(deck.id, id)).run();

export const saveTree = (db: Db, id: string, tree: Tree) =>
	db.update(deck).set({ tree }).where(eq(deck.id, id)).run();

export const deleteDeck = (db: Db, id: string) => db.delete(deck).where(eq(deck.id, id)).run();
