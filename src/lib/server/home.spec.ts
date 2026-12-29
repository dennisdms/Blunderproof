import { parseUci } from 'chessops/util';
import { describe, expect, it } from 'vitest';
import { parseGames } from '../games';
import { Rating, type Grade } from '../srs';
import { addMove, emptyTree } from '../tree';
import { deckCards, reviewCard } from './cards';
import { openDb } from './db/open';
import { analysis, database, review, reviewTarget } from './db/schema';
import { createDeck, passDeck, setNewPerDay } from './decks';
import { setSide, storeGames } from './games';
import { home, streak, WEEKS } from './home';

const tree = addMove(emptyTree(), [], parseUci('e2e4')!).tree;

/** A database with a one-move deck, practiced at each of `times`. */
function setup(times: Date[] = [], grade: Grade = Rating.Good) {
	const db = openDb(':memory:');
	const deck = createDeck(db, 'Italian', 'white', tree);
	const { key } = deckCards(db, deck)[0];
	for (const at of times) reviewCard(db, deck.id, key, grade, at);
	return { db, deck };
}

// A Saturday.
const NOW = new Date(2026, 11, 26, 15);
const day = (d: number, h = 12) => new Date(2026, 11, d, h);

describe('streak', () => {
	it('counts days in a row up to today, and lays out whole weeks from Monday', () => {
		const { db } = setup([day(20), day(24), day(25, 0), day(25, 23), day(26)]);
		const s = streak(db, NOW);
		expect(s).toMatchObject({ days: 3, today: true, week: 4 });
		expect(s.calendar).toHaveLength((WEEKS - 1) * 7 + 6);
		expect(new Date(`${s.calendar[0].day}T00:00`).getDay()).toBe(1);
		expect(s.calendar.at(-1)).toEqual({ day: '2026-12-26', count: 1 });
		expect(s.calendar.at(-2)).toEqual({ day: '2026-12-25', count: 2 });
	});

	it('isn’t lost until a whole day is missed', () => {
		expect(streak(setup([day(24), day(25)]).db, NOW)).toMatchObject({ days: 2, today: false });
		expect(streak(setup([day(23), day(24)]).db, NOW).days).toBe(0);
		expect(streak(setup().db, NOW)).toMatchObject({ days: 0, week: 0 });
	});
});

describe('home', () => {
	it('leads with the deck that has the most to practice', () => {
		const { db, deck } = setup();
		const bigger = createDeck(
			db,
			'London',
			'white',
			addMove(addMove(tree, [0], parseUci('e7e5')!).tree, [0, 0], parseUci('g1f3')!).tree
		);
		expect(home(db).practice).toMatchObject({ next: { id: bigger.id }, more: 1, moves: 3 });
		setNewPerDay(db, bigger.id, 0);
		expect(home(db).practice).toMatchObject({ next: { id: deck.id }, more: 0, moves: 1 });
	});

	it('goes on to the next deck when you pass on one, for today', () => {
		const { db, deck } = setup();
		const other = createDeck(db, 'London', 'white', tree);
		passDeck(db, deck.id, NOW);
		expect(home(db, NOW).practice).toMatchObject({ next: { id: other.id }, more: 0, moves: 1 });
		passDeck(db, other.id, NOW);
		expect(home(db, NOW).practice).toMatchObject({ next: undefined, moves: 0, decks: 2 });
		expect(home(db, day(27)).practice).toMatchObject({ more: 1, moves: 2 });
	});

	it('lists moves missed more than once lately', () => {
		expect(home(setup([day(25)], Rating.Again).db, NOW).missed).toEqual([]);
		const { db, deck } = setup([day(24), day(25)], Rating.Again);
		expect(home(db, NOW).missed).toMatchObject([{ deck: { id: deck.id }, misses: 2, path: [] }]);
		expect(home(db, new Date(2027, 5, 1)).missed).toEqual([]);
	});

	it('shows lessons, causes and games from your side, each game once', () => {
		const { db } = setup();
		const pgn = `[White "Opp"]\n[Black "Fan"]\n[Result "1-0"]\n[UTCDate "2024.02.12"]\n\n1. e4 e5 2. Nf3 Qh4 3. Nxh4 1-0`;
		for (const id of ['a', 'b']) {
			db.insert(database)
				.values({
					id,
					name: id,
					source: 'chesscom',
					username: 'fan',
					timeClasses: ['blitz'],
					since: '2024-01'
				})
				.run();
		}
		const [gameId] = storeGames(db, 'a', parseGames(pgn).games, 'chesscom').added;
		storeGames(db, 'b', parseGames(pgn).games, 'chesscom');
		db.insert(analysis)
			.values({
				gameId,
				engineId: 'sf',
				engineName: 'sf',
				depth: 1,
				status: 'done',
				accuracyWhite: 90,
				accuracyBlack: 40
			})
			.run();
		const r = db
			.insert(review)
			.values({ gameId, engineId: 'sf', side: 'black', status: 'reviewed', reviewedAt: day(20) })
			.returning()
			.get();
		db.insert(reviewTarget)
			.values({
				reviewId: r.id,
				ply: 4,
				kind: 'mistake',
				class: 'blunder',
				loss: 50,
				cause: 'threat',
				lesson: 'Look first.'
			})
			.run();

		setSide(db, gameId, 'white');
		const h = home(db, NOW);
		expect(h.lessons).toMatchObject([
			{ lesson: 'Look first.', san: 'Qh4', opponent: 'Opp', lastMove: 'd8h4' }
		]);
		expect(h.causes).toEqual([{ label: 'Missed their threat', n: 1 }]);
		expect(h.latest).toMatchObject([
			{ id: gameId, side: 'black', opponent: 'Opp', result: 'lost', accuracy: 40 }
		]);
		expect(home(db, new Date(2027, 5, 1)).causes).toEqual([]);
	});
});
