import { describe, expect, it } from 'vitest';
import { replay } from './games';
import type { PositionEval } from './review';
import {
	acceptable,
	findTargets,
	judgeByLines,
	prepareLines,
	refutationOver,
	resultFor,
	timeClass,
	winFor,
	type TopLine
} from './targets';

const cp = (n: number, pv?: string[]): PositionEval => ({ score: { cp: n }, pv });
const moves = (n: number) => Array.from({ length: n }, () => 'a1a1');

describe('findTargets', () => {
	it('finds your mistakes and blunders, not the opponent’s or your inaccuracies', () => {
		// White: ply 1 an inaccuracy (−5.5%), ply 3 a blunder (−26%); Black loses nothing.
		const evals = [cp(0), cp(-60), cp(-60), cp(-400), cp(-400)];
		const targets = findTargets(moves(4), evals, 0, 'white');
		expect(targets.map((t) => [t.ply, t.kind])).toEqual([[3, 'mistake']]);
		expect(findTargets(moves(4), evals, 0, 'black')).toEqual([]);
	});

	it('finds chances missed after the opponent’s mistake', () => {
		// Black blunders at ply 2 (50% → 93%); White's ply 3 gives most of it back.
		const evals = [cp(0), cp(0), cp(700), cp(100), cp(100)];
		expect(findTargets(moves(4), evals, 0, 'white')).toEqual([
			expect.objectContaining({ ply: 3, kind: 'missed' })
		]);
	});

	it('skips mistakes in positions already decided', () => {
		// White is already winning (97%) when ply 3 gives some of it away.
		const evals = [cp(0), cp(1000), cp(1000), cp(400)];
		expect(findTargets(moves(3), evals, 0, 'white')).toEqual([]);
	});

	it('skips book moves', () => {
		const evals = [cp(0), cp(-300), cp(-300)];
		expect(findTargets(moves(2), evals, 2, 'white')).toEqual([]);
	});

	it('keeps the five costliest, in the order played', () => {
		// White's odd plies each lose more than the last; Black's give it back.
		const evals: PositionEval[] = [cp(0)];
		for (let i = 1; i <= 7; i++) evals.push(cp(-150 - 20 * i), cp(0));
		const targets = findTargets(moves(14), evals, 0, 'white');
		expect(targets.map((t) => t.ply)).toEqual([5, 7, 9, 11, 13]);
	});
});

describe('acceptable', () => {
	it('takes moves within 10% of the best for the mover', () => {
		expect(acceptable(60, 52, 'white')).toBe(true);
		expect(acceptable(60, 49, 'white')).toBe(false);
		expect(acceptable(40, 48, 'black')).toBe(true);
		expect(acceptable(40, 51, 'black')).toBe(false);
	});
});

describe('refutationOver', () => {
	it('goes on while captures or checks are coming, up to six plies', () => {
		expect(refutationOver(2, 'Nc6', 'd4')).toBe(true);
		expect(refutationOver(2, 'Bxc6', 'dxc6')).toBe(false);
		expect(refutationOver(2, 'Nc6', 'Qxh7+')).toBe(false);
		expect(refutationOver(6, 'Bxc6', 'dxc6')).toBe(true);
	});
});

describe('winFor', () => {
	it('is from the side’s view', () => {
		expect(winFor(cp(0), 'black')).toBe(50);
		expect(winFor({ end: 'white' }, 'black')).toBe(0);
	});
});

describe('timeClass', () => {
	it('classes time controls like Chess.com', () => {
		expect(timeClass('60')).toBe('bullet');
		expect(timeClass('120+1')).toBe('bullet');
		expect(timeClass('180+2')).toBe('blitz');
		expect(timeClass('600')).toBe('rapid');
		expect(timeClass('1/86400')).toBe('daily');
		expect(timeClass('-')).toBeUndefined();
	});
});

describe('resultFor', () => {
	it('reads the result from your side', () => {
		expect(resultFor('1-0', 'white')).toBe('won');
		expect(resultFor('1-0', 'black')).toBe('lost');
		expect(resultFor('1/2-1/2', 'black')).toBe('drawn');
		expect(resultFor('*', 'white')).toBeUndefined();
	});
});

describe('prepareLines', () => {
	const fens = replay(['e4', 'e5', 'Nf3', 'Qh4']).fens;
	/** A search that knows some positions' lines, by FEN, and nothing else. */
	const searcher = (known: Record<string, TopLine[]>) => {
		const asked: string[] = [];
		const search = (fen: string) => {
			asked.push(fen);
			return Promise.resolve(known[fen] ?? []);
		};
		return { search, asked };
	};

	it('searches before the move, and the refutation until it’s quiet', async () => {
		const { search, asked } = searcher({
			[fens[3]]: [{ pv: ['b8c6', 'f1c4'], win: 50 }],
			// Nxh4 Nc6 Bc4: the reply and the move after it are quiet, so that's it.
			[fens[4]]: [
				{ pv: ['f3h4', 'b8c6', 'f1c4'], win: 96 },
				{ pv: ['d2d3', 'h4e7'], win: 60 }
			]
		});
		const lines = await prepareLines(fens[3], fens[4], search);
		expect(lines.better).toEqual([{ pv: ['b8c6', 'f1c4'], win: 50 }]);
		expect(Object.keys(lines.refutation)).toEqual(['']);
		expect(asked).toEqual([fens[3], fens[4]]);
	});

	it('follows the refutation while it’s forcing, keyed by the moves there', async () => {
		const start = replay([]).fens[0];
		const after = (sans: string) => replay(sans.split(' ')).fens.at(-1)!;
		const { search } = searcher({
			// 1. e4 d5, and exd5 is next: go on. 2. exd5 Qxd5 is a capture: go on.
			[start]: [{ pv: ['e2e4', 'd7d5', 'e4d5'], win: 55 }],
			[after('e4 d5')]: [{ pv: ['e4d5', 'd8d5', 'b1c3'], win: 60 }]
		});
		const lines = await prepareLines(start, start, search);
		expect(Object.keys(lines.refutation)).toEqual(['', 'e2e4 d7d5', 'e2e4 d7d5 e4d5 d8d5']);
	});

	it('leaves out the refutation when there’s no mistake', async () => {
		const { search, asked } = searcher({});
		expect(await prepareLines(fens[3], undefined, search)).toEqual({ better: [], refutation: {} });
		expect(asked).toEqual([fens[3]]);
	});
});

describe('judgeByLines', () => {
	const lines: TopLine[] = [
		{ pv: ['b8c6'], win: 50 },
		{ pv: ['d7d6'], win: 55 },
		{ pv: ['f7f6'], win: 70 }
	];

	it('judges a listed move by its line', () => {
		expect(judgeByLines(lines, 'd7d6', 'black', 30)).toBe(true);
		expect(judgeByLines(lines, 'f7f6', 'black', 30)).toBe(false);
	});

	it('turns down a move that isn’t listed when the listed ones run out of good moves', () => {
		expect(judgeByLines(lines, 'd8g5', 'black', 30)).toBe(false);
		// Every legal move is listed.
		expect(judgeByLines(lines.slice(0, 2), 'd8g5', 'black', 2)).toBe(false);
	});

	it('can’t say for a move that isn’t listed when the listed ones are all good', () => {
		expect(judgeByLines(lines.slice(0, 2), 'd8g5', 'black', 30)).toBeUndefined();
		expect(judgeByLines([], 'd8g5', 'black', 30)).toBeUndefined();
	});
});
