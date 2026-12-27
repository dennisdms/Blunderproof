import { describe, expect, it } from 'vitest';
import { between, branchBefore, lineKeys, lineStarts, planLines } from './lines';
import { positionAt, positionKey, sansAt, treeFromPgn, type Path, type Tree } from './tree';

const tree = (pgn: string): Tree => treeFromPgn(pgn).tree;
const sans = (t: Tree, paths: Path[]) => paths.map((p) => sansAt(t, p).join(' '));
const key = (t: Tree, sanLine: string) => {
	const path: Path = [];
	let node = t;
	for (const san of sanLine.split(' ').filter(Boolean)) {
		const i = node.children.findIndex((c) => c.san === san);
		path.push(i);
		node = node.children[i];
	}
	return positionKey(positionAt(t, path).pos);
};

// White deck: 1.d4 with three Black replies; White's alternative 2.c4 isn't drilled.
const deck = tree(
	'1. d4 Nf6 (1... d5 2. Bf4 e6 3. e3) (1... f5 2. g3) 2. Bg5 (2. c4 e6) Ne4 3. Bf4 *'
);

describe('between', () => {
	it('steps forward and back through the moves in between', () => {
		expect(between([0], [0, 0, 0, 0])).toEqual([
			[0, 0],
			[0, 0, 0]
		]);
		expect(between([0, 0, 0], [])).toEqual([[0, 0], [0]]);
	});

	it('goes back to the branch before following another line', () => {
		expect(between([0, 0, 0], [0, 1, 0])).toEqual([[0, 0], [0], [0, 1]]);
	});

	it('has nothing between neighbours or a position and itself', () => {
		expect(between([0], [0, 0])).toEqual([]);
		expect(between([0, 0], [0])).toEqual([]);
		expect(between([0, 0], [0, 0])).toEqual([]);
	});

	it('spreads evenly over a long way', () => {
		const to: Path = Array<number>(100).fill(0);
		expect(between([], to, 4).map((p) => p.length)).toEqual([20, 40, 60, 80]);
	});
});

describe('planLines', () => {
	it('plays every opponent branch depth first, following your main moves', () => {
		expect(sans(deck, planLines(deck, 'white', []))).toEqual([
			'd4 Nf6 Bg5 Ne4 Bf4',
			'd4 d5 Bf4 e6 e3',
			'd4 f5 g3'
		]);
	});

	it('starts later lines at the branch they leave the previous one', () => {
		const lines = planLines(deck, 'white', []);
		expect(lineStarts(lines, []).map((p) => sansAt(deck, p).join(' '))).toEqual(['', 'd4', 'd4']);
	});

	it('plays only the lines below a chosen position', () => {
		expect(sans(deck, planLines(deck, 'white', [0, 1]))).toEqual(['d4 d5 Bf4 e6 e3']);
	});

	it('skips branches without relevant positions and stops after the last one', () => {
		const relevant = new Set([key(deck, 'd4 d5')]);
		expect(sans(deck, planLines(deck, 'white', [], relevant))).toEqual(['d4 d5 Bf4']);
	});

	it('works from the black side', () => {
		const black = tree('1. e4 (1. d4 d5) 1... c5 2. Nf3 (2. Nc3 Nc6) 2... d6 *');
		expect(sans(black, planLines(black, 'black', []))).toEqual([
			'e4 c5 Nf3 d6',
			'e4 c5 Nc3 Nc6',
			'd4 d5'
		]);
	});
});

describe('lineKeys', () => {
	it('collects the positions you answer below a position', () => {
		const keys = lineKeys(deck, 'white', [0, 1]);
		expect(keys).toEqual(new Set([key(deck, 'd4 d5'), key(deck, 'd4 d5 Bf4 e6')]));
	});
});

describe('branchBefore', () => {
	it('finds the last opponent branch before a position', () => {
		const t = tree('1. d4 Nf6 (1... d5 2. c4) 2. c4 e6 (2... g6 3. Nc3) 3. Nc3 *');
		// 1.d4 Nf6 2.c4 e6 → the branch after 2.c4 (e6 / g6).
		expect(sansAt(t, branchBefore(t, 'white', [0, 0, 0, 0], []))).toEqual(['d4', 'Nf6', 'c4']);
		expect(branchBefore(t, 'white', [0, 0], [])).toEqual([0]);
		expect(branchBefore(t, 'white', [0, 0], [0, 0])).toEqual([0, 0]);
	});
});
