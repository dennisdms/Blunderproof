import { describe, expect, it } from 'vitest';
import { parseGames } from '../games';
import { accuracyOver, finalPositions, openingsOf, ratingsOver, resultsOf } from './database-stats';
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
	it('gives the openings of each color from the player’s side, unfinished games aside', () => {
		const { db, added } = setup();
		// Turning the board changes nothing about who played what.
		setSide(db, added[0], 'black');
		const { white, black } = openingsOf(db, 'd', 'fan');
		expect(white).toMatchObject({ games: 2, won: 1, drawn: 0, lost: 1 });
		expect(white.children.map((m) => [m.san, m.games, m.won])).toEqual([
			['d4', 1, 0],
			['e4', 1, 1]
		]);
		expect(black).toMatchObject({ games: 1, won: 0, drawn: 1, lost: 0 });
	});

	it('keeps openings to the games of a range', () => {
		const { db } = setup();
		const over = (range: 'week' | 'latest', day: string) => {
			const { white, black } = openingsOf(db, 'd', 'fan', range, undefined, new Date(day));
			return [white.games, black.games];
		};
		expect(over('week', '2024-02-18T12:00Z')).toEqual([1, 0]);
		expect(over('week', '2024-03-18T12:00Z')).toEqual([0, 0]);
		const many = Array.from({ length: 30 }, (_, i) => pgn('Fan', `X${i}`, '1-0', 20, '1. e4 e5'));
		storeGames(db, 'd', parseGames(many.join('\n\n')).games, 'chesscom');
		expect(over('latest', '2024-03-18T12:00Z')).toEqual([30, 0]);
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
		expect(openingsOf(db, 'd', 'fan', 'all', controls).white).toMatchObject({ games: 1 });
		expect(listGames(db, 'd', 'fan', { controls })).toMatchObject({
			total: 1,
			games: [{ black: 'R1050' }]
		});
	});
});
