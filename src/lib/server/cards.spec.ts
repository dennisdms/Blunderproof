import { parseUci } from 'chessops/util';
import { describe, expect, it } from 'vitest';
import { Rating, State } from '../srs';
import { addMove, emptyTree, type Tree } from '../tree';
import { deckStats, practiceQueue, reviewCard } from './cards';
import { openDb } from './db/open';
import { createDeck, deleteDeck, getDeck, saveTree, setNewPerDay } from './decks';

function line(...ucis: string[]): Tree {
	return ucis.reduce((acc, u) => addMove(acc.tree, acc.path, parseUci(u)!), {
		tree: emptyTree(),
		path: [] as number[]
	}).tree;
}

const setup = () => {
	const db = openDb(':memory:');
	const d = createDeck(db, 'Italian', 'white', line('e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1c4'));
	return { db, d };
};

describe('cards', () => {
	it('creates one card per position the deck answers', () => {
		const { db, d } = setup();
		expect(deckStats(db, d)).toMatchObject({ unseen: 3, due: 0, learned: 0, newToday: 3 });
	});

	it('keeps progress for surviving positions when the tree changes', () => {
		const { db, d } = setup();
		const e4 = practiceQueue(db, d, 'all').find((i) => i.path.length === 0)!;
		reviewCard(db, d.id, e4.key, Rating.Good);
		saveTree(db, d.id, line('e2e4', 'c7c5', 'g1f3'));
		const deck = getDeck(db, d.id)!;
		const queue = practiceQueue(db, deck, 'all');
		expect(queue).toHaveLength(2);
		expect(queue.find((i) => i.key === e4.key)!.card.reps).toBe(1);
	});

	it('limits new cards per day and schedules reviews', () => {
		const { db, d } = setup();
		setNewPerDay(db, d.id, 2);
		const deck = getDeck(db, d.id)!;
		const queue = practiceQueue(db, deck, 'due');
		expect(queue).toHaveLength(2);
		const next = reviewCard(db, d.id, queue[0].key, Rating.Again)!;
		expect(next.state).toBe(State.Learning);
		const stats = deckStats(db, deck);
		expect(stats).toMatchObject({ unseen: 2, newToday: 1 });
		const later = new Date(Date.now() + 60 * 60_000);
		expect(deckStats(db, deck, later).due).toBe(1);
	});

	it('removes cards and reviews with the deck', () => {
		const { db, d } = setup();
		reviewCard(db, d.id, practiceQueue(db, d, 'all')[0].key, Rating.Good);
		deleteDeck(db, d.id);
		expect(db.$client.prepare('select count(*) n from card').get()).toEqual({ n: 0 });
		expect(db.$client.prepare('select count(*) n from review_log').get()).toEqual({ n: 0 });
	});
});
