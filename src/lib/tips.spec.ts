import { Chess } from 'chessops/chess';
import { parseFen } from 'chessops/fen';
import { describe, expect, it } from 'vitest';
import { replay } from './games';
import type { PositionEval } from './review';
import { causeOf, hungPiece, missedFork, missedPin, moveTips, phaseOf, timeTrouble } from './tips';

const cp = (n: number, pv?: string[]): PositionEval => ({ score: { cp: n }, pv });
const fensOf = (sans: string) => replay(sans.split(' ')).fens;

describe('hungPiece', () => {
	it('finds a piece the engine’s reply wins', () => {
		const fens = fensOf('e4 e5 Nf3');
		expect(hungPiece(fens[3], 'd8h4', { pv: ['f3h4', 'b8c6'] })).toMatchObject({
			kind: 'hung',
			detail: 'Nxh4 wins your queen.'
		});
	});

	it('leaves out even trades and replies that don’t capture', () => {
		const fens = fensOf('e4 e5 Nf3 Nc6 Bb5 a6');
		// Bxc6 dxc6: a bishop for a knight.
		expect(hungPiece(fens[6], 'b5c6', { pv: ['d7c6', 'e1g1'] })).toBeUndefined();
		expect(hungPiece(fens[6], 'e1g1', { pv: ['g8f6'] })).toBeUndefined();
	});
});

describe('missedFork', () => {
	// The Fried Liver: after 5...Nxd5, 6. Nxf7 forks the queen and the rook.
	const fens = fensOf('e4 e5 Nf3 Nc6 Bc4 Nf6 Ng5 d5 exd5 Nxd5');

	it('finds a move attacking two bigger pieces', () => {
		expect(missedFork(fens[10], { pv: ['g5f7'] })).toMatchObject({
			kind: 'fork',
			detail: 'Nxf7 attacked the queen and rook.'
		});
	});

	it('leaves out quiet moves', () => {
		expect(missedFork(fens[10], { pv: ['d2d3'] })).toBeUndefined();
	});
});

describe('missedPin', () => {
	it('finds a bishop pinning a knight to the king', () => {
		const fens = fensOf('e4 e5 Nf3 Nc6 d4 d6');
		expect(missedPin(fens[6], { pv: ['f1b5'] })).toMatchObject({
			kind: 'pin',
			detail: 'Bb5 pinned the knight to the king.'
		});
	});

	it('leaves out a line with two pieces in the way', () => {
		const fens = fensOf('e4 e5 Nf3 Nc6');
		// d7 is still there, between c6 and e8.
		expect(missedPin(fens[4], { pv: ['f1b5'] })).toBeUndefined();
	});
});

describe('timeTrouble', () => {
	it('flags less than a tenth of the starting time, or 30 seconds without one', () => {
		expect(timeTrouble(10, '180+2')).toMatchObject({ detail: '0:10 left on the clock.' });
		expect(timeTrouble(40, '180')).toBeUndefined();
		expect(timeTrouble(20, null)).toBeDefined();
		expect(timeTrouble(5, '1/86400')).toBeUndefined();
		expect(timeTrouble(null, '180')).toBeUndefined();
	});
});

describe('phaseOf', () => {
	it('is the opening for 10 moves each, then by material', () => {
		expect(phaseOf(Chess.default(), 20)).toBe('opening');
		expect(phaseOf(Chess.default(), 21)).toBe('middlegame');
		const rookEnding = Chess.fromSetup(
			parseFen('8/5k2/8/8/8/8/R4K2/7r w - - 0 40').unwrap()
		).unwrap();
		expect(phaseOf(rookEnding, 79)).toBe('endgame');
	});
});

describe('moveTips', () => {
	const game = (sans: string, result: string, clocks: (number | null)[] | null = null) => {
		const moves = sans.split(' ');
		return { ...replay(moves), clocks, timeControl: '180', result };
	};

	it('tips flagged moves only', () => {
		const g = game('e4 e5 Nf3 Qh4 Nxh4', '1-0', [170, 168, 160, 12, 150]);
		const evals = [
			cp(30, ['e2e4']),
			cp(30, ['e7e5']),
			cp(30, ['g1f3']),
			cp(0, ['b8c6']),
			cp(900, ['f3h4', 'b8c6']),
			cp(900, ['b8c6'])
		];
		const tips = moveTips(g, evals, 3);
		expect(tips[3].tips.map((t) => t.kind)).toEqual(['hung', 'time']);
		expect(tips.filter((t) => t.tips.length)).toHaveLength(1);
		expect(tips.map((t) => t.phase)).toEqual(Array(5).fill('opening'));
		// Time trouble comes first: it's what led to the hung piece.
		expect(causeOf(tips[3].tips)).toBe('time');
		expect(causeOf(tips[3].tips.filter((t) => t.kind === 'hung'))).toBe('threat');
	});

	it('finds a winning position let go in a game not won', () => {
		const sans = 'Nf3 Nf6 Ng1 Ng8 Nf3 Nf6 Ng1 Ng8';
		// White is winning after its first three moves, then lets it go.
		const evals = [cp(0), ...Array.from({ length: 6 }, () => cp(800)), cp(0), cp(0)];
		const drawn = moveTips(game(sans, '1/2-1/2'), evals, 0);
		expect(drawn[6].tips.map((t) => t.kind)).toEqual(['conversion']);
		expect(moveTips(game(sans, '1-0'), evals, 0)[6].tips).toEqual([]);
	});
});
