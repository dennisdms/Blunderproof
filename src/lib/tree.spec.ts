import { parseUci } from 'chessops/util';
import { describe, expect, it } from 'vitest';
import {
	addMove,
	deckPositions,
	deleteNode,
	emptyTree,
	findLine,
	merge,
	openingFen,
	pgnFromTree,
	positionAt,
	promote,
	sansAt,
	setComment,
	setShapes,
	treeFromPgn,
	validateTree,
	type Tree
} from './tree';

const uci = (s: string) => parseUci(s)!;

function line(...ucis: string[]): Tree {
	return ucis.reduce((acc, u) => addMove(acc.tree, acc.path, uci(u)), {
		tree: emptyTree(),
		path: [] as number[]
	}).tree;
}

describe('openingFen', () => {
	it('follows the main line, up to a number of moves', () => {
		const tree = addMove(line('e2e4', 'e7e5', 'g1f3'), [], uci('d2d4')).tree;
		expect(openingFen(tree)).toBe('rnbqkbnr/pppp1ppp/8/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R');
		expect(openingFen(tree, 1)).toBe('rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR');
		expect(openingFen(emptyTree())).toBe('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR');
	});
});

describe('addMove', () => {
	it('appends moves as SAN and reuses existing children', () => {
		const first = addMove(emptyTree(), [], uci('e2e4'));
		expect(first.tree.children[0].san).toBe('e4');
		const again = addMove(first.tree, [], uci('e2e4'));
		expect(again.tree.children).toHaveLength(1);
		expect(again.path).toEqual([0]);
		expect(addMove(again.tree, [], uci('d2d4')).path).toEqual([1]);
	});

	it('rejects illegal moves', () => {
		expect(() => addMove(emptyTree(), [], uci('e2e5'))).toThrow();
	});
});

describe('tree editing', () => {
	const base = () => {
		let tree = line('e2e4', 'e7e5', 'g1f3');
		({ tree } = addMove(tree, [0], uci('c7c5')));
		return tree;
	};

	it('deletes a line and everything after it', () => {
		const tree = deleteNode(base(), [0, 0]);
		expect(tree.children[0].children.map((c) => c.san)).toEqual(['c5']);
	});

	it('promotes a variation to main line', () => {
		const { tree, path } = promote(base(), [0, 1]);
		expect(tree.children[0].children.map((c) => c.san)).toEqual(['c5', 'e5']);
		expect(path).toEqual([0, 0]);
	});

	it('sets and clears comments', () => {
		let tree = setComment(base(), [0], '  best by test ');
		expect(tree.children[0].comment).toBe('best by test');
		tree = setComment(tree, [0], '');
		expect(tree.children[0].comment).toBeUndefined();
	});

	it('replays a path into a position', () => {
		const { pos, lastMove } = positionAt(base(), [0, 0, 0]);
		expect(pos.turn).toBe('black');
		expect(lastMove).toEqual(uci('g1f3'));
		expect(sansAt(base(), [0, 1])).toEqual(['e4', 'c5']);
	});
});

describe('merge', () => {
	it('adds new moves as variations and keeps existing comments', () => {
		const a = setComment(line('e2e4', 'e7e5'), [0], 'mine');
		const b = setComment(line('e2e4', 'c7c5'), [0], 'theirs');
		const tree = merge(a, b);
		expect(tree.children[0].comment).toBe('mine');
		expect(tree.children[0].children.map((c) => c.san)).toEqual(['e5', 'c5']);
	});
});

describe('deckPositions', () => {
	it("yields one card per position on the deck color's move, answered by the main line", () => {
		let tree = line('e2e4', 'e7e5', 'g1f3', 'b8c6');
		({ tree } = addMove(tree, [0], uci('c7c5')));
		const white = deckPositions(tree, 'white');
		expect(white.map((p) => p.answer)).toEqual(['e4', 'Nf3']);
		const black = deckPositions(tree, 'black');
		expect(black.map((p) => p.answer)).toEqual(['e5', 'Nc6']);
	});

	it('shares one card between transpositions', () => {
		// 1.Nf3 Nf6 2.d4 and 1.d4 Nf6 2.Nf3 reach the same position; black answers once.
		let tree = line('g1f3', 'g8f6', 'd2d4', 'e7e6');
		tree = merge(tree, line('d2d4', 'g8f6', 'g1f3', 'd7d5'));
		const answers = deckPositions(tree, 'black').map((p) => p.answer);
		expect(answers).toEqual(['Nf6', 'e6', 'Nf6']);
	});
});

describe('treeFromPgn', () => {
	it('keeps variations and comments, stripping clock commands', () => {
		const { tree, games, errors } = treeFromPgn(
			'1. e4 { King pawn [%clk 0:05:00] } e5 (1... c5 { Sicilian }) 2. Nf3 *'
		);
		expect(errors).toEqual([]);
		expect(games).toBe(1);
		expect(tree.children[0].comment).toBe('King pawn');
		expect(tree.children[0].children.map((c) => c.san)).toEqual(['e5', 'c5']);
		expect(tree.children[0].children[1].comment).toBe('Sicilian');
	});

	it('keeps arrows and highlighted squares from comments', () => {
		const { tree } = treeFromPgn('1. e4 { [%cal Gg1f3,Rd8h4] [%csl Yf7] Aim at f7 } *');
		expect(tree.children[0].comment).toBe('Aim at f7');
		expect(tree.children[0].shapes).toEqual(['Gg1f3', 'Rd8h4', 'Yf7']);
	});

	it('merges multiple games and reports the failing one', () => {
		const { tree, games, errors } = treeFromPgn(
			'[Event "A"]\n\n1. e4 e5 *\n\n[Event "B"]\n\n1. e4 Ke7 2. Qh5 Kf9 *\n\n[Event "C"]\n\n1. d4 *'
		);
		expect(games).toBe(2);
		expect(errors).toHaveLength(1);
		expect(errors[0]).toMatch(/Game 2 \(B\)/);
		expect(tree.children.map((c) => c.san)).toEqual(['e4', 'd4']);
	});

	it('rejects games from a custom starting position', () => {
		const { errors } = treeFromPgn('[FEN "8/8/8/8/8/8/4K3/4k3 w - - 0 1"]\n\n1. Kd3 *');
		expect(errors[0]).toMatch(/standard starting position/);
	});
});

describe('pgnFromTree', () => {
	it('round-trips variations, comments and shapes through PGN', () => {
		const { tree } = treeFromPgn(
			'1. e4 { Best by test [%cal Ge2e4] } e5 (1... c5 2. Nf3) 2. Nf3 *'
		);
		const pgn = pgnFromTree(tree);
		expect(pgn).toBe('1. e4 { Best by test [%cal Ge2e4] } e5 ( 1... c5 2. Nf3 ) 2. Nf3 *\n');
		expect(treeFromPgn(pgn).tree).toEqual(tree);
	});
});

describe('findLine', () => {
	const { tree } = treeFromPgn('1. e4 e5 (1... c5 2. Nf3) 2. Nf3 *');

	it('finds a line given as movetext, with or without move numbers', () => {
		expect(findLine(tree, '1. e4 c5 2. Nf3')).toEqual([0, 1, 0]);
		expect(findLine(tree, 'e4 e5')).toEqual([0, 0]);
	});

	it('says which move the deck is missing', () => {
		expect(() => findLine(tree, '1. e4 e5 2. Bc4')).toThrow('The deck has no Bc4 after e4 e5');
		expect(() => findLine(tree, '')).toThrow('No moves given');
	});
});

describe('validateTree', () => {
	it('keeps valid shapes and drops the rest', () => {
		const tree = validateTree({
			children: [{ san: 'e4', shapes: ['Ge2e4', 'Xz9', 3], children: [] }]
		});
		expect(tree.children[0].shapes).toEqual(['Ge2e4']);
		expect(setShapes(tree, [0], []).children[0].shapes).toBeUndefined();
	});

	it('normalizes valid trees and rejects illegal moves', () => {
		const tree = validateTree({ children: [{ san: 'e4', extra: 1, children: [] }] });
		expect(tree).toEqual({ children: [{ san: 'e4', children: [] }] });
		expect(() => validateTree({ children: [{ san: 'e5', children: [] }] })).toThrow();
	});
});
