import { describe, expect, it } from 'vitest';
import { parseGames } from '../games';
import {
	accuracyOver,
	activityOver,
	ACTIVITY_WEEKS,
	finalPositions,
	numbersOf,
	openingsOf,
	ratingsOver,
	resultsOf
} from './database-stats';
import { openDb } from './db/open';
import { analysis, database } from './db/schema';
import { listGames, setSide, speedsOf, storeGames } from './games';

const pgn = (white: string, black: string, result: string, day: number, moves: string) =>
	`[White "${white}"]\n[Black "${black}"]\n[Result "${result}"]\n[UTCDate "2024.02.${day}"]\n\n${moves} ${result}`;

function setup() {
	const db = openDb(':memory:');
	db.insert(database)
		.values({
			id: 'd',
			name: 'Fan',
			source: 'chesscom',
			username: 'fan',
			timeClasses: ['blitz'],
			since: '2024-01'
		})
		.run();
	const { added } = storeGames(
		db,
		'd',
		parseGames(
			[
				pgn('Fan', 'A', '1-0', 10, '1. e4 c5 2. Nf3'),
				pgn('B', 'Fan', '1/2-1/2', 11, '1. e4 c5 2. Nc3'),
				pgn('Fan', 'C', '0-1', 12, '1. d4 d5 2. c4'),
				pgn('Fan', 'D', '*', 13, '1. e4 c5')
			].join('\n\n')
		).games,
		'chesscom'
	);
	return { db, added };
}

describe('database stats', () => {
	it('gives the openings played most, both colors together, unfinished games aside', () => {
		const { db, added } = setup();
		// Turning the board changes nothing about who played what.
		setSide(db, added[0], 'black');
		const openings = openingsOf(db, 'd', 'fan');
		expect(openings).toMatchObject([
			{ name: 'Sicilian Defense', games: 2, won: 1, drawn: 1, lost: 0, white: 1, black: 0 },
			{ name: "Queen's Gambit", games: 1, won: 0, drawn: 0, lost: 1, white: 0 }
		]);
		expect(openings[1].black).toBeUndefined();
		const variations = openings[0].variations;
		expect(variations.reduce((sum, v) => sum + v.games, 0)).toBe(2);
		expect(variations.map((v) => v.name)).toContain('Closed');
	});

	it('lists five openings at most', () => {
		const { db } = setup();
		const firsts = ['1. e4 e6', '1. e4 c6', '1. f4', '1. e4 d5', '1. e4 d6', '1. b3'];
		const more = firsts.map((moves, i) => pgn('Fan', `Y${i}`, '1-0', 20, moves));
		storeGames(db, 'd', parseGames(more.join('\n\n')).games, 'chesscom');
		const openings = openingsOf(db, 'd', 'fan');
		expect(openings).toHaveLength(5);
		expect(openings[0].name).toBe('Sicilian Defense');
	});

	it('keeps openings to the games of a range', () => {
		const { db } = setup();
		const over = (range: 'week' | 'latest', day: string) =>
			openingsOf(db, 'd', 'fan', range, undefined, new Date(day)).map((o) => o.games);
		expect(over('week', '2024-02-18T12:00Z')).toEqual([1]);
		expect(over('week', '2024-03-18T12:00Z')).toEqual([]);
		const many = Array.from({ length: 30 }, (_, i) => pgn('Fan', `X${i}`, '1-0', 20, '1. e4 e5'));
		storeGames(db, 'd', parseGames(many.join('\n\n')).games, 'chesscom');
		expect(over('latest', '2024-03-18T12:00Z')).toEqual([30]);
	});

	it('sums the finished games up in numbers', () => {
		const { db } = setup();
		expect(numbersOf(db, 'd', 'fan')).toEqual({
			averageMoves: 2,
			averageTime: undefined,
			totalTime: undefined,
			streak: 1,
			checkmates: 0,
			fastestCheckmate: undefined,
			longest: 2,
			highestBeaten: undefined
		});
		const mate = (day: number, control: string, elo: number, end: string) =>
			`[White "Fan"]\n[Black "M${day}"]\n[BlackElo "${elo}"]\n[Result "1-0"]\n[TimeControl "${control}"]\n` +
			`[UTCDate "2024.02.${day}"]\n[UTCTime "23:50:00"]\n[EndDate "2024.02.${end}"]\n[EndTime "00:10:00"]\n\n` +
			'1. e4 e5 2. Qh5 Nc6 3. Bc4 Nf6 4. Qxf7# 1-0';
		// Over midnight; a daily game's days don't count.
		const games = [mate(14, '600', 1200, '15'), mate(15, '1/86400', 1300, '19')];
		storeGames(db, 'd', parseGames(games.join('\n\n')).games, 'chesscom');
		expect(numbersOf(db, 'd', 'fan')).toMatchObject({
			averageTime: 20 * 60_000,
			totalTime: 20 * 60_000,
			streak: 2,
			checkmates: 2,
			fastestCheckmate: 4,
			longest: 4,
			highestBeaten: 1300
		});
		const none = numbersOf(db, 'd', 'fan', 'week', undefined, new Date('2025-01-01'));
		expect(none).toBeUndefined();
	});

	it('counts the games of each day of the last year, from a Monday up to today', () => {
		const { db } = setup();
		storeGames(db, 'd', parseGames(pgn('Fan', 'E', '1-0', 12, '1. c4 e5')).games, 'chesscom');
		// A Wednesday; at noon, as a game's day is the server's.
		const days = activityOver(db, 'd', undefined, new Date(2024, 1, 14, 12));
		expect(days).toHaveLength((ACTIVITY_WEEKS - 1) * 7 + 3);
		expect(new Date(`${days[0].day}T00:00`).getDay()).toBe(1);
		expect(days.at(-1)!.day).toBe('2024-02-14');
		expect(days.reduce((sum, d) => sum + d.count, 0)).toBe(5);
		expect(Math.max(...days.map((d) => d.count))).toBe(2);
		// More than a year on, none are left.
		const later = activityOver(db, 'd', undefined, new Date(2025, 2, 14, 12));
		expect(later.every((d) => d.count === 0)).toBe(true);
	});

	it('gives the player’s accuracy oldest first, a game with two analyses once', () => {
		const { db, added } = setup();
		setSide(db, added[0], 'black');
		const analyse = (gameId: string, engineId: string, white: number, black: number, at: number) =>
			db
				.insert(analysis)
				.values({
					gameId,
					engineId,
					engineName: engineId,
					depth: 1,
					status: 'done',
					accuracyWhite: white,
					accuracyBlack: black,
					createdAt: new Date(at)
				})
				.run();
		analyse(added[1], 'a', 10, 60, 1);
		analyse(added[0], 'a', 70, 10, 2);
		analyse(added[0], 'b', 80, 10, 3);
		expect(
			accuracyOver(db, 'd', 'fan').map(({ opponent, accuracy }) => [opponent, accuracy])
		).toEqual([
			['A', 80],
			['B', 60]
		]);
		const now = new Date('2024-02-17T12:00Z');
		const over = (range: 'week' | 'month' | 'all') =>
			accuracyOver(db, 'd', 'fan', range, undefined, now).map((g) => g.opponent);
		expect(over('week')).toEqual(['B']);
		expect(over('month')).toEqual(['A', 'B']);
		expect(over('all')).toEqual(['A', 'B']);
	});

	it('knows how each game ended up', () => {
		const { db, added } = setup();
		expect(finalPositions(db, [added[3], 'gone'])).toEqual(
			new Map([
				[added[3], { fen: 'rnbqkbnr/pp1ppppp/8/2p5/4P3/8/PPPP1PPP/RNBQKBNR', lastMove: 'c7c5' }]
			])
		);
	});

	it('gives results in all and by color, unfinished games aside', () => {
		const { db } = setup();
		expect(resultsOf(db, 'd', 'fan')).toEqual({
			all: { won: 1, drawn: 1, lost: 1 },
			white: { won: 1, drawn: 0, lost: 1 },
			black: { won: 0, drawn: 1, lost: 0 }
		});
	});

	it('gives the rating at each speed by day, and keeps to one speed when asked', () => {
		const { db } = setup();
		const rated = (day: number, time: string, elo: number, opponent: number, tc: string) =>
			`[White "Fan"]\n[Black "R${opponent}"]\n[WhiteElo "${elo}"]\n[BlackElo "${opponent}"]\n` +
			`[Result "1-0"]\n[UTCDate "2024.03.${day}"]\n[UTCTime "${time}"]\n[TimeControl "${tc}"]\n\n1. e4 1-0`;
		storeGames(
			db,
			'd',
			parseGames(
				[
					rated(12, '12:00:00', 1010, 900, '600'),
					rated(10, '12:00:00', 1000, 1100, '600'),
					rated(10, '12:30:00', 1020, 950, '600'),
					rated(11, '12:00:00', 800, 1050, '180')
				].join('\n\n')
			).games,
			'chesscom'
		);
		expect(
			ratingsOver(db, 'd', 'fan').map((r) => ({ ...r, days: r.days.map((d) => d.rating) }))
		).toEqual([
			{ speed: 'rapid', games: 3, now: 1010, best: 1020, days: [1020, 1010] },
			{ speed: 'blitz', games: 1, now: 800, best: 800, days: [800] }
		]);

		// Kept to one speed, everything counts its games alone.
		const speeds = speedsOf(db, 'd');
		expect(speeds).toEqual([
			{ speed: 'rapid', games: 3, controls: ['600'] },
			{ speed: 'blitz', games: 1, controls: ['180'] }
		]);
		const { controls } = speeds[1];
		expect(resultsOf(db, 'd', 'fan', controls)).toMatchObject({
			all: { won: 1, drawn: 0, lost: 0 }
		});
		expect(openingsOf(db, 'd', 'fan', 'all', controls)).toMatchObject([{ games: 1 }]);
		expect(listGames(db, 'd', 'fan', { controls })).toMatchObject({
			total: 1,
			games: [{ black: 'R1050' }]
		});
	});
});
