import { describe, expect, it } from 'vitest';
import { gameAccuracy, judge, moveAccuracy, verdict, whiteWin, type PositionEval } from './review';

const cp = (n: number, pv?: string[]): PositionEval => ({ score: { cp: n }, pv });

describe('whiteWin', () => {
	it('reads scores, mates and finished games', () => {
		expect(whiteWin(cp(0))).toBe(50);
		expect(whiteWin({ score: { mate: -2 } })).toBe(0);
		expect(whiteWin({ end: 'white' })).toBe(100);
		expect(whiteWin({ end: 'draw' })).toBe(50);
		expect(whiteWin({})).toBeUndefined();
	});
});

describe('judge', () => {
	it('classes each move by the winning chances the mover gave away', () => {
		const moves = ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1c4', 'g8f6'];
		const evals = [
			cp(20, ['e2e4']),
			cp(30, ['e7e5']), // book
			cp(30, ['g1f3']), // book
			cp(30, ['g8f6']), // Nf3 was the engine's move: best
			cp(80, ['f1b5']), // Black's Nc6 isn't Nf6 and gave away ~4.5%: good
			cp(80, ['d7d6']), // White's Bc4 isn't Bb5 but cost nothing: excellent
			cp(800) // Black's Nf6 gave away a lot: blunder
		];
		expect(judge(moves, evals, 2).map((v) => v?.class)).toEqual([
			'book',
			'book',
			'best',
			'good',
			'excellent',
			'blunder'
		]);
	});

	it('leaves moves without evals unjudged and judges finished games by their result', () => {
		const v = judge(
			['f2f3', 'e7e5', 'g2g4', 'd8h4'],
			[cp(0), cp(-60), cp(-60), cp(-600), { end: 'black' }],
			0
		);
		expect(v.map((x) => x?.class)).toEqual(['inaccuracy', 'excellent', 'blunder', 'excellent']);
		expect(judge(['e2e4'], [cp(0)], 0)).toEqual([undefined]);
	});

	it('takes black’s side for black’s moves', () => {
		const [, black] = judge(['e2e4', 'f7f6'], [cp(0), cp(30), cp(400)], 0);
		expect(black?.class).toBe('blunder');
		expect(black?.loss).toBeGreaterThan(20);
	});
});

describe('verdict', () => {
	it('judges one move for its mover once both evals are in', () => {
		expect(verdict('black', cp(0), cp(900), false)?.class).toBe('blunder');
		expect(verdict('white', cp(0), cp(900), false)?.class).toBe('excellent');
		expect(verdict('white', cp(30), cp(20), true)?.class).toBe('best');
		expect(verdict('white', cp(30), undefined, true)).toBeUndefined();
	});
});

describe('accuracy', () => {
	it('is 100 for a move that loses nothing and falls with the loss', () => {
		expect(moveAccuracy(0)).toBe(100);
		expect(moveAccuracy(10)).toBeCloseTo(64.6, 1);
		expect(moveAccuracy(100)).toBe(0);
	});

	it('is high for both sides in a quiet game and low for the side that blundered', () => {
		const quiet = gameAccuracy([cp(20), cp(25), cp(20), cp(25), cp(20)])!;
		expect(quiet.white).toBeGreaterThan(95);
		expect(quiet.black).toBeGreaterThan(95);
		const blunder = gameAccuracy([cp(20), cp(25), cp(20), cp(25), cp(900)])!;
		expect(blunder.black).toBeLessThan(60);
		expect(blunder.white).toBeGreaterThan(90);
		expect(gameAccuracy([cp(0), {}])).toBeUndefined();
	});
});
