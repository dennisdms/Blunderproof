import { describe, expect, it } from 'vitest';
import { parseGames } from '../games';
import { accuracyOver, finalPositions, winsByOpening } from './database-stats';
import { openDb } from './db/open';
import { analysis, database } from './db/schema';
import { setSide, storeGames } from './games';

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
	it('gives the share of games won by opening family from the player’s side, unfinished games aside', () => {
		const { db, added } = setup();
		// Turning the board changes nothing about who won.
		setSide(db, added[0], 'black');
		expect(winsByOpening(db, 'd', 'fan')).toEqual([
			{ name: 'Sicilian Defense', games: 2, won: 50 },
			{ name: 'Queen’s Gambit'.replace('’', "'"), games: 1, won: 0 }
		]);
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
			accuracyOver(db, 'd', 'fan', range, now).map((g) => g.opponent);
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
});
