import { parseUci } from 'chessops/util';
import { describe, expect, it } from 'vitest';
import { parseGames } from '../games';
import type { PositionEval } from '../review';
import { Rating } from '../srs';
import { addMove, emptyTree } from '../tree';
import { deckCards, reviewCard } from './cards';
import { setMine } from './databases';
import { openDb } from './db/open';
import { analysis, database, review } from './db/schema';
import { createDeck, passDeck, setNewPerDay } from './decks';
import { storeGames } from './games';
import { home, lossReason, streak } from './home';

const tree = addMove(emptyTree(), [], parseUci('e2e4')!).tree;

/** A database with a one-move deck, practiced at each of `times`. */
function setup(times: Date[] = []) {
	const db = openDb(':memory:');
	const deck = createDeck(db, 'Italian', 'white', tree);
	const { key } = deckCards(db, deck)[0];
	for (const at of times) reviewCard(db, deck.id, key, Rating.Good, at);
	return { db, deck };
}

// A Saturday.
const NOW = new Date(2026, 11, 26, 15);
const day = (d: number, h = 12) => new Date(2026, 11, d, h);

/** Adds a Chess.com player's database to `db`. */
const addDatabase = (db: ReturnType<typeof openDb>, id: string, username = 'fan') =>
	db
		.insert(database)
		.values({
			id,
			name: id,
			source: 'chesscom',
			username,
			timeClasses: ['blitz'],
			since: '2026-12'
		})
		.run();

interface Played {
	/** The day in December 2026. */
	on: number;
	result: string;
	elo?: number;
	white?: string;
	black?: string;
	control?: string;
}
let link = 0;
const played = ({
	on,
	result,
	elo = 1500,
	white = 'Fan',
	black = 'Opp',
	control = '180'
}: Played) =>
	parseGames(
		[
			`[White "${white}"]`,
			`[Black "${black}"]`,
			`[WhiteElo "${elo}"]`,
			`[BlackElo "1400"]`,
			`[Result "${result}"]`,
			`[TimeControl "${control}"]`,
			`[UTCDate "2026.12.${on}"]`,
			'[UTCTime "12:00:00"]',
			`[Link "https://example.com/${++link}"]`,
			'',
			`1. e4 e5 2. Qh5 Nc6 ${result}`
		].join('\n')
	).games;

describe('streak', () => {
	it('counts days in a row up to today', () => {
		expect(streak(setup([day(20), day(24), day(25, 0), day(25, 23), day(26)]).db, NOW)).toBe(3);
	});

	it('isn’t lost until a whole day is missed', () => {
		expect(streak(setup([day(24), day(25)]).db, NOW)).toBe(2);
		expect(streak(setup([day(23), day(24)]).db, NOW)).toBe(0);
		expect(streak(setup().db, NOW)).toBe(0);
	});
});

describe('today', () => {
	it('leads with the deck that has the most to practice', () => {
		const { db, deck } = setup();
		const bigger = createDeck(
			db,
			'London',
			'white',
			addMove(addMove(tree, [0], parseUci('e7e5')!).tree, [0, 0], parseUci('g1f3')!).tree
		);
		expect(home(db).practice).toMatchObject({ next: { id: bigger.id }, more: 1 });
		setNewPerDay(db, bigger.id, 0);
		expect(home(db).practice).toMatchObject({ next: { id: deck.id }, more: 0 });
	});

	it('goes on to the next deck when you pass on one, for today', () => {
		const { db, deck } = setup();
		const other = createDeck(db, 'London', 'white', tree);
		passDeck(db, deck.id, NOW);
		expect(home(db, NOW).practice).toMatchObject({ next: { id: other.id }, more: 0 });
		passDeck(db, other.id, NOW);
		expect(home(db, NOW).practice).toMatchObject({ next: undefined, decks: 2 });
		expect(home(db, day(27)).practice).toMatchObject({ more: 1 });
	});
});

describe('week', () => {
	it('is only about databases marked as yours, each game once', () => {
		const { db } = setup();
		addDatabase(db, 'a');
		addDatabase(db, 'b');
		addDatabase(db, 'rival', 'rival');
		const game = played({ on: 25, result: '1-0' });
		storeGames(db, 'a', game, 'chesscom');
		storeGames(db, 'b', game, 'chesscom');
		storeGames(db, 'rival', played({ on: 25, result: '0-1', white: 'Rival' }), 'chesscom');
		expect(home(db, NOW).week).toBeUndefined();

		setMine(db, 'a', true);
		setMine(db, 'b', true);
		expect(home(db, NOW).week?.results).toEqual({ won: 1, drawn: 0, lost: 0 });
		expect(home(db, NOW).week?.losses).toEqual([]);
	});

	it('covers 7 days, with ratings against the last game before them', () => {
		const { db } = setup();
		addDatabase(db, 'a');
		setMine(db, 'a', true);
		for (const g of [
			{ on: 10, result: '1-0', elo: 1480 },
			{ on: 18, result: '0-1', elo: 1470 },
			{ on: 20, result: '1-0', elo: 1478 },
			{ on: 25, result: '1/2-1/2', elo: 1485 },
			{ on: 24, result: '0-1', elo: 1200, control: '600' },
			{ on: 25, result: '1-0', elo: 1190, control: '600' },
			{ on: 26, result: '1-0', elo: 1210, control: '600' },
			// Not played this week, so not listed.
			{ on: 11, result: '1-0', elo: 900, control: '60' }
		])
			storeGames(db, 'a', played(g), 'chesscom');
		expect(home(db, NOW).week).toMatchObject({ results: { won: 3, drawn: 1, lost: 1 } });
		expect(home(db, NOW).week?.ratings).toEqual([
			{ player: 'Fan', speed: 'rapid', now: 1210, change: 10 },
			{ player: 'Fan', speed: 'blitz', now: 1485, change: 15 }
		]);
	});

	it('lists losses with a reason where analysed, those first, without reviewed ones', () => {
		const { db } = setup();
		addDatabase(db, 'a');
		setMine(db, 'a', true);
		const lose = (on: number, black: string) =>
			storeGames(db, 'a', played({ on, result: '0-1', black }), 'chesscom').added[0];
		const analysed = lose(22, 'analysed');
		lose(23, 'older');
		lose(25, 'newer');
		const done = lose(26, 'done');
		lose(21, 'oldest');
		const evals: PositionEval[] = [30, 30, 40, 600, -600].map((cp) => ({ score: { cp } }));
		db.insert(analysis)
			.values({
				gameId: analysed,
				engineId: 'sf',
				engineName: 'sf',
				depth: 1,
				status: 'done',
				evals
			})
			.run();
		db.insert(review)
			.values({ gameId: done, engineId: 'sf', side: 'white', status: 'reviewed', reviewedAt: NOW })
			.run();

		const { losses, results } = home(db, NOW).week!;
		expect(results.lost).toBe(5);
		expect(losses.map((l) => l.opponent)).toEqual(['analysed', 'newer', 'older']);
		expect(losses[0]).toMatchObject({ reason: { kind: 'winning', ply: 4 }, lastMove: 'b8c6' });
		expect(losses[1].reason).toBeUndefined();
	});
});

describe('why a loss is worth a look', () => {
	const evals = (...cps: number[]): PositionEval[] => cps.map((cp) => ({ score: { cp } }));
	const moves = ['a4', 'a5', 'h4', 'h5'];

	it('is that you were winning, until the move that ended it', () => {
		expect(lossReason(moves, evals(0, 0, 400, -300, -300), 'white')).toMatchObject({
			kind: 'winning',
			ply: 3
		});
		expect(lossReason(moves, evals(0, 0, 0, 0, 400), 'white')).toMatchObject({
			kind: 'winning',
			ply: undefined
		});
		expect(lossReason(moves, evals(0, 0, 0, -400, 300), 'black')).toMatchObject({
			kind: 'winning',
			ply: 4
		});
	});

	it('is your worst blunder otherwise, or nothing', () => {
		expect(lossReason(moves, evals(0, 0, 0, -500, -500), 'white')).toMatchObject({
			kind: 'blunder',
			ply: 3
		});
		expect(lossReason(moves, evals(0, -20, -40, -60, -80), 'white')).toBeUndefined();
	});
});
