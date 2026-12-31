import { Chess } from 'chessops/chess';
import { parseFen } from 'chessops/fen';
import { describe, expect, it } from 'vitest';
import { formatScore, likelySans, parseInfo, parseMoveStat, pvSans, winPercent } from './uci';

describe('uci', () => {
	it('names the likely moves, without the tiny chances', () => {
		const moves = [
			{ uci: 'g1f3', percent: 60 },
			{ uci: 'e2e4', percent: 39.5 },
			{ uci: 'a2a3', percent: 0.5 }
		];
		expect(likelySans(Chess.default(), moves).map((m) => m.san)).toEqual(['Nf3', 'e4']);
	});

	it('reads a line, with the score from White’s side', () => {
		const info =
			'info depth 18 seldepth 25 multipv 2 score cp 35 nodes 1000 nps 500 time 2 pv e2e4 e7e5 g1f3';
		expect(parseInfo(info, 'white')).toEqual({
			rank: 2,
			depth: 18,
			score: { cp: 35 },
			pv: ['e2e4', 'e7e5', 'g1f3']
		});
		expect(parseInfo(info, 'black')?.score).toEqual({ cp: -35 });
		expect(parseInfo('info depth 5 score mate 3 pv h5f7', 'black')).toMatchObject({
			rank: 1,
			score: { mate: -3 }
		});
	});

	it('skips other output and unfinished scores', () => {
		expect(parseInfo('info string NNUE enabled', 'white')).toBeUndefined();
		expect(parseInfo('info depth 10 currmove e2e4 currmovenumber 1', 'white')).toBeUndefined();
		expect(parseInfo('info depth 10 score cp 20 lowerbound pv e2e4', 'white')).toBeUndefined();
		expect(parseInfo('bestmove e2e4', 'white')).toBeUndefined();
	});

	it('turns scores into winning chances and text', () => {
		expect(winPercent({ cp: 0 })).toBe(50);
		expect(winPercent({ cp: 300 })).toBeGreaterThan(75);
		expect(winPercent({ cp: -300 })).toBeLessThan(25);
		expect(winPercent({ mate: 2 })).toBe(100);
		expect(winPercent({ mate: -2 })).toBe(0);
		expect(formatScore({ cp: 35 })).toBe('+0.35');
		expect(formatScore({ cp: -120 })).toBe('−1.20');
		expect(formatScore({ cp: 0 })).toBe('0.00');
		expect(formatScore({ mate: -3 })).toBe('−M3');
	});

	it('writes the line in SAN, up to the first illegal move', () => {
		const pos = Chess.fromSetup(
			parseFen('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1').unwrap()
		).unwrap();
		expect(pvSans(pos, ['e2e4', 'e7e5', 'g1f3'])).toEqual(['e4', 'e5', 'Nf3']);
		expect(pvSans(pos, ['e2e4', 'e2e4'])).toEqual(['e4']);
	});

	it('reads how likely Lc0 thinks each move is', () => {
		expect(
			parseMoveStat(
				'info string e2e4  (322 ) N:       0 (+ 0) (P: 41.20%) (WL:  -.-----) (D: -.---) (Q: -0.01000)'
			)
		).toEqual({ uci: 'e2e4', percent: 41.2 });
		// As Lc0 v0.32 prints it, running Maia 1500 at the start.
		expect(
			parseMoveStat(
				'info string b1a3  (34  ) N:       0 (+ 0) (P:  0.04%) (WL:  -.-----) (D: -.---) (M:  -.-) (Q:  0.04017) (U: 0.00075) (S:  0.04092) (V:  -.----) '
			)
		).toEqual({ uci: 'b1a3', percent: 0.04 });
		expect(
			parseMoveStat(
				'info string node  (  20) N:       1 (+ 0) (P:  0.00%) (WL:  0.03821) (D: 0.038) (M:  0.0) (Q:  0.03821) (V:  0.0402) '
			)
		).toBeUndefined();
		expect(parseMoveStat('info string e7e8q (1)  N: 0 (P:  0.05%)')).toEqual({
			uci: 'e7e8q',
			percent: 0.05
		});
		expect(parseMoveStat('info string node  ( 20) N: 1 (+ 0) (P: 100.00%)')).toBeUndefined();
		expect(parseMoveStat('info depth 1 score cp 12 pv e2e4')).toBeUndefined();
	});
});
