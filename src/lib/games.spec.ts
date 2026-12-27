import { describe, expect, it } from 'vitest';
import {
	clocksAt,
	formatClock,
	formatTimeControl,
	gameTree,
	moveTimes,
	parseGames,
	replay
} from './games';
import { judge } from './review';

const CHESSCOM = `[Event "Live Chess"]
[Site "Chess.com"]
[Date "2024.03.05"]
[White "alice"]
[Black "bob"]
[Result "1-0"]
[WhiteElo "1500"]
[BlackElo "1480"]
[TimeControl "180+2"]
[UTCDate "2024.03.05"]
[UTCTime "18:30:00"]
[Link "https://www.chess.com/game/live/123"]

1. e4 {[%clk 0:03:01.5]} 1... e5 {[%clk 0:02:59]} 2. Qh5 {[%clk 0:03:00]} 2... Nc6 {[%clk 0:02:58]} 3. Bc4 Nf6 4. Qxf7# 1-0`;

describe('parseGames', () => {
	it('reads players, ratings, time, link, moves and clocks', () => {
		const { games, errors } = parseGames(CHESSCOM);
		expect(errors).toEqual([]);
		expect(games[0]).toMatchObject({
			white: 'alice',
			black: 'bob',
			whiteElo: 1500,
			blackElo: 1480,
			result: '1-0',
			timeControl: '180+2',
			playedAt: new Date('2024-03-05T18:30:00Z'),
			link: 'https://www.chess.com/game/live/123',
			moves: ['e4', 'e5', 'Qh5', 'Nc6', 'Bc4', 'Nf6', 'Qxf7#']
		});
		expect(games[0].clocks).toEqual([181.5, 179, 180, 178, null, null, null]);
	});

	it('takes a Lichess-style Site URL as the link and leaves out missing headers', () => {
		const { games } = parseGames('[Site "https://lichess.org/abcd1234"]\n\n1. d4 d5 *');
		expect(games[0]).toMatchObject({
			white: '?',
			whiteElo: null,
			result: '*',
			playedAt: null,
			link: 'https://lichess.org/abcd1234',
			clocks: null
		});
	});

	it('names the games it skips and keeps the rest', () => {
		const pgn = [
			'[White "A"]\n[Black "B"]\n\n1. e4 e5 2. Ke3 *',
			'[White "C"]\n[Black "D"]\n[Variant "Chess960"]\n[SetUp "1"]\n[FEN "bbqnnrkr/pppppppp/8/8/8/8/PPPPPPPP/BBQNNRKR w HFhf - 0 1"]\n\n1. e4 *',
			'[White "E"]\n[Black "F"]\n[Variant "Crazyhouse"]\n\n1. e4 *',
			'[White "G"]\n[Black "H"]\n\n*',
			'[White "I"]\n[Black "J"]\n\n1. c4 *'
		].join('\n\n');
		const { games, errors } = parseGames(pgn);
		expect(games.map((g) => g.white)).toEqual(['I']);
		expect(errors).toEqual([
			'Game 1 (A vs B): illegal move Ke3 at ply 3',
			'Game 2 (C vs D): only standard chess from the usual starting position is supported',
			'Game 3 (E vs F): only standard chess from the usual starting position is supported',
			'Game 4 (G vs H): no moves'
		]);
	});
});

describe('gameTree', () => {
	it('is one line of moves', () => {
		expect(gameTree(['e4', 'e5'])).toEqual({
			children: [{ san: 'e4', children: [{ san: 'e5', children: [] }] }]
		});
	});
});

describe('formatTimeControl', () => {
	it.each([
		['180+2', '3+2'],
		['600', '10 min'],
		['90+0', '1.5 min'],
		['30', '30s'],
		['1/86400', '1d'],
		['-', '—'],
		[null, '—']
	])('%s → %s', (tc, shown) => expect(formatTimeControl(tc)).toBe(shown));
});

describe('moveTimes', () => {
	it('takes each move’s time from the clocks, with the increment', () => {
		// 3+2: White spends 5s, 12s and 29s; Black 1s, then its clock is missing, so the next is unknown too.
		expect(moveTimes([177, 181, 167, null, 140, 150], '180+2')).toEqual([
			5,
			1,
			12,
			undefined,
			29,
			undefined
		]);
	});

	it('knows nothing without clocks, or for daily games', () => {
		expect(moveTimes(null, '180+2')).toEqual([]);
		expect(moveTimes([86000], '1/86400')).toEqual([]);
	});
});

describe('replay', () => {
	it('writes castling as engines do, so it can be the best move', () => {
		const short = replay('e4 e5 Nf3 Nf6 Bc4 Bc5 O-O O-O'.split(' '));
		expect(short.ucis.slice(-2)).toEqual(['e1g1', 'e8g8']);
		const long = replay('d4 d5 Nc3 Nc6 Bf4 Bf5 Qd2 Qd7 O-O-O O-O-O'.split(' '));
		expect(long.ucis.slice(-2)).toEqual(['e1c1', 'e8c8']);
		const evals = short.fens.map((_, i) => ({
			score: { cp: 20 },
			pv: i === 6 ? ['e1g1'] : ['a2a3']
		}));
		expect(judge(short.ucis, evals, 0)[6]?.class).toBe('best');
	});
});

describe('clocksAt', () => {
	it('gives each side’s clock after its last move, the starting time before its first', () => {
		const clocks = [177, 181, 167, null];
		expect(clocksAt(clocks, '180+2', 0)).toEqual({ white: 180, black: 180, running: 'white' });
		expect(clocksAt(clocks, '180+2', 3)).toEqual({ white: 167, black: 181, running: 'black' });
		// A move without a clock keeps the one before.
		expect(clocksAt(clocks, '180+2', 4)).toEqual({ white: 167, black: 181, running: 'white' });
		expect(clocksAt(null, '180+2', 2)).toBeUndefined();
	});

	it('formats seconds as a clock', () => {
		expect(formatClock(65)).toBe('1:05');
		expect(formatClock(3725)).toBe('1:02:05');
		expect(formatClock(undefined)).toBe('—');
	});
});
