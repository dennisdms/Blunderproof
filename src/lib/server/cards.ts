import { and, eq, gte, inArray, sql } from 'drizzle-orm';
import { newCard, scheduler, shuffle, State, type Card, type Grade } from '../srs';
import { deckPositions, type Path } from '../tree';
import type { Db } from './db/open';
import { card, deck, reviewLog, type CardRow, type Deck } from './db/schema';

export const toCard = (row: Omit<CardRow, 'id' | 'deckId' | 'key'>): Card => ({
	due: row.due,
	stability: row.stability,
	difficulty: row.difficulty,
	scheduled_days: row.scheduledDays,
	learning_steps: row.learningSteps,
	reps: row.reps,
	lapses: row.lapses,
	state: row.state,
	last_review: row.lastReview ?? undefined
});

export const fromCard = (c: Card) => ({
	due: c.due,
	stability: c.stability,
	difficulty: c.difficulty,
	scheduledDays: c.scheduled_days,
	learningSteps: c.learning_steps,
	reps: c.reps,
	lapses: c.lapses,
	state: c.state,
	lastReview: c.last_review ?? null
});

/** Makes the deck's cards match its tree: new positions get fresh cards, removed ones are dropped, the rest keep their progress. */
export function syncCards(db: Db, d: Pick<Deck, 'id' | 'tree' | 'color'>) {
	const keys = new Set(deckPositions(d.tree, d.color).map((p) => p.key));
	db.transaction((tx) => {
		const existing = tx
			.select({ key: card.key })
			.from(card)
			.where(eq(card.deckId, d.id))
			.all()
			.map((r) => r.key);
		const gone = existing.filter((k) => !keys.has(k));
		if (gone.length) {
			tx.delete(card)
				.where(and(eq(card.deckId, d.id), inArray(card.key, gone)))
				.run();
		}
		const have = new Set(existing);
		const added = [...keys].filter((k) => !have.has(k));
		if (added.length) {
			const now = new Date();
			tx.insert(card)
				.values(added.map((key) => ({ deckId: d.id, key, ...fromCard(newCard(now)) })))
				.run();
		}
	});
}

/** Brings every deck's cards in line with its tree, e.g. for decks created before cards existed. */
export function syncAllCards(db: Db) {
	for (const d of db.select().from(deck).all()) syncCards(db, d);
}

const startOfDay = (now: Date) => new Date(now.getFullYear(), now.getMonth(), now.getDate());

/** New cards introduced today, i.e. reviewed for the first time since local midnight. */
function newSeenToday(db: Db, deckId: string, now: Date): number {
	const row = db
		.select({ n: sql<number>`count(distinct ${reviewLog.cardId})` })
		.from(reviewLog)
		.innerJoin(card, eq(card.id, reviewLog.cardId))
		.where(
			and(
				eq(card.deckId, deckId),
				eq(reviewLog.state, State.New),
				gte(reviewLog.review, startOfDay(now))
			)
		)
		.get();
	return row?.n ?? 0;
}

export interface DeckStats {
	/** Seen cards due now. */
	due: number;
	/** Cards never reviewed. */
	unseen: number;
	/** Unseen cards that can still be introduced today. */
	newToday: number;
	/** Seen cards not yet due. */
	learned: number;
	/** When the next seen card falls due, if none is due now. */
	nextDue?: Date;
}

export function deckStats(db: Db, d: Pick<Deck, 'id' | 'newPerDay'>, now = new Date()): DeckStats {
	const rows = db.select().from(card).where(eq(card.deckId, d.id)).all();
	const seen = rows.filter((r) => r.state !== State.New);
	const due = seen.filter((r) => r.due <= now).length;
	const unseen = rows.length - seen.length;
	const upcoming = seen.filter((r) => r.due > now).map((r) => r.due.getTime());
	return {
		due,
		unseen,
		newToday: Math.min(unseen, Math.max(0, d.newPerDay - newSeenToday(db, d.id, now))),
		learned: upcoming.length,
		nextDue: due === 0 && upcoming.length ? new Date(Math.min(...upcoming)) : undefined
	};
}

export interface QueueItem {
	key: string;
	/** Path in the tree to the position, as found by `deckPositions`. */
	path: Path;
	card: Card;
}

/** Every card in the deck, in tree order, with the path to its position. */
export function deckCards(db: Db, d: Deck): QueueItem[] {
	const rows = new Map(
		db
			.select()
			.from(card)
			.where(eq(card.deckId, d.id))
			.all()
			.map((r) => [r.key, r])
	);
	return deckPositions(d.tree, d.color).flatMap((p) => {
		const row = rows.get(p.key);
		return row ? [{ key: p.key, path: p.path, card: toCard(row) }] : [];
	});
}

/**
 * Cards to practice, shuffled: seen cards that are due plus today's allowance of new cards,
 * taken in tree order. With `keys`, only those positions are considered.
 */
export function practiceQueue(
	db: Db,
	d: Deck,
	now = new Date(),
	keys?: ReadonlySet<string>
): QueueItem[] {
	const items = deckCards(db, d).filter((i) => !keys || keys.has(i.key));
	const due = items.filter((i) => i.card.state !== State.New && i.card.due <= now);
	const fresh = items
		.filter((i) => i.card.state === State.New)
		.slice(0, deckStats(db, d, now).newToday);
	return shuffle([...due, ...fresh]);
}

/** Records a review of the card for `key` and returns its new schedule. */
export function reviewCard(db: Db, deckId: string, key: string, grade: Grade, now = new Date()) {
	const row = db
		.select()
		.from(card)
		.where(and(eq(card.deckId, deckId), eq(card.key, key)))
		.get();
	if (!row) return undefined;
	const { card: next, log } = scheduler.next(toCard(row), now, grade);
	db.transaction((tx) => {
		tx.update(card).set(fromCard(next)).where(eq(card.id, row.id)).run();
		tx.insert(reviewLog)
			.values({
				cardId: row.id,
				rating: log.rating,
				state: log.state,
				due: log.due,
				stability: log.stability,
				difficulty: log.difficulty,
				scheduledDays: log.scheduled_days,
				learningSteps: log.learning_steps,
				review: log.review
			})
			.run();
	});
	return next;
}
