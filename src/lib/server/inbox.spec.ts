import { parseUci } from 'chessops/util';
import { describe, expect, it } from 'vitest';
import { parseGames } from '../games';
import type { PositionEval } from '../review';
import { Rating } from '../srs';
import { addMove, emptyTree } from '../tree';
import { deckCards, reviewCard } from './cards';
import { openDb } from './db/open';
import { analysis, database } from './db/schema';
import { createDeck, listDecks, passDeck, setNewPerDay } from './decks';
import { storeGames } from './games';
import { inboxCount, listInboxItems } from './inbox';
import { ready, requestReview, reviewsToPrepare } from './reviews';

const cp = (n: number, pv?: string[]): PositionEval => ({ score: { cp: n }, pv });

// Black (the fan) hangs the queen with 2...Qh4: a game with a moment to review.
const PGN = `[White "Opp"]\n[Black "Fan"]\n[Result "1-0"]\n[TimeControl "180"]\n[UTCDate "2024.02.12"]\n\n1. e4 e5 2. Nf3 Qh4 3. Nxh4 1-0`;
const EVALS = [30, 30, 30, 0, 900, 900].map((n) => cp(n, ['e2e4']));

function setup() {
	const db = openDb(':memory:');
	const deck = createDeck(db, 'Italian', 'white', addMove(emptyTree(), [], parseUci('e2e4')!).tree);
	db.insert(database)
		.values({
			id: 'd',
			name: 'Fan',
			source: 'chesscom',
			username: 'Fan',
			timeClasses: ['blitz'],
			since: '2024-01'
		})
		.run();
	const [gameId] = storeGames(db, 'd', parseGames(PGN).games, 'chesscom').added;
	requestReview(db, { gameId, databaseId: 'd', engineId: 'sf', side: 'black', manual: true });
	db.insert(analysis)
		.values({ gameId, engineId: 'sf', engineName: 'sf', depth: 18, status: 'done', evals: EVALS })
		.run();
	for (const r of reviewsToPrepare(db)) {
		ready(
			db,
			r.id,
			r.targets.map((t) => ({ ...t, lines: null }))
		);
	}
	return { db, deck };
}

describe('inbox', () => {
	it('lists decks with practice to do and games to review, newest first', () => {
		const { db } = setup();
		// The deck's new card is due today, after the 2024 game.
		expect(listInboxItems(db).map((i) => i.kind)).toEqual(['deck', 'game']);
		expect(inboxCount(db)).toBe(2);
	});

	it('leaves out decks with nothing to practice today', () => {
		const { db, deck } = setup();
		setNewPerDay(db, deck.id, 0);
		expect(listInboxItems(db).map((i) => i.kind)).toEqual(['game']);
		// Once learned, the card falls due again later.
		setNewPerDay(db, deck.id, 20);
		reviewCard(db, deck.id, deckCards(db, deck)[0].key, Rating.Good);
		expect(inboxCount(db)).toBe(1);
		const later = new Date(Date.now() + 30 * 86_400_000);
		expect(listInboxItems(db, {}, later).map((i) => i.kind)).toEqual(['deck', 'game']);
	});

	it('leaves out a deck you passed on until the next day', () => {
		const { db, deck } = setup();
		const evening = new Date(2030, 0, 5, 23, 30);
		passDeck(db, deck.id, new Date(2030, 0, 5, 9));
		expect(listInboxItems(db, {}, evening).map((i) => i.kind)).toEqual(['game']);
		expect(inboxCount(db, evening)).toBe(1);
		// Its practice is still there to do.
		expect(listDecks(db, evening)).toMatchObject([{ newToday: 1, passedToday: true }]);
		const nextDay = new Date(2030, 0, 6, 0, 30);
		expect(listInboxItems(db, {}, nextDay).map((i) => i.kind)).toEqual(['deck', 'game']);
	});

	it('filters games, which leaves the decks out', () => {
		const { db } = setup();
		expect(listInboxItems(db, { timeClass: 'blitz' }).map((i) => i.kind)).toEqual(['game']);
		expect(listInboxItems(db, { result: 'won' })).toEqual([]);
	});
});
