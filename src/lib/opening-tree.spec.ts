import { describe, expect, it } from 'vitest';
import { followLine, numbered, openingTree, sunburst } from './opening-tree';

const game = (moves: string, result: 'won' | 'drawn' | 'lost' = 'won') => ({
	sans: moves.split(' '),
	result
});

const tree = openingTree(
	[
		game('e4 c5 Nf3 d6 d4', 'lost'),
		game('e4 e5 Nf3 Nc6'),
		game('e4 e5 Nf3 Nf6', 'drawn'),
		game('d4 d5 c4')
	],
	(pos) => (pos.fullmoves === 1 && pos.turn === 'black' ? 'First move' : undefined)
);

describe('openingTree', () => {
	it('counts results through each move, the one played most first', () => {
		expect(tree).toMatchObject({ games: 4, won: 2, drawn: 1, lost: 1 });
		expect(tree.children.map((c) => [c.san, c.games])).toEqual([
			['e4', 3],
			['d4', 1]
		]);
		expect(tree.children[0].children[0]).toMatchObject({ san: 'e5', games: 2, won: 1, drawn: 1 });
	});

	it('follows a line until one game is left in it', () => {
		expect(tree.children[1].children).toEqual([]);
		expect(followLine(tree, ['e4', 'c5', 'Nf3']).sans).toEqual(['e4', 'c5']);
		expect(followLine(tree, ['e4', 'e5', 'Nf3', 'Nf6']).node).toMatchObject({ drawn: 1 });
	});

	it('names a line by the last named position in it', () => {
		expect(followLine(tree, ['e4', 'e5']).name).toBe('First move');
		expect(tree.children[0].children[0].name).toBeUndefined();
	});

	it('has nothing without games', () => {
		expect(openingTree([])).toMatchObject({ games: 0, children: [] });
		expect(sunburst(openingTree([]))).toEqual([]);
	});
});

describe('sunburst', () => {
	const hues = (moves: string[]) =>
		Object.fromEntries(sunburst(openingTree(moves.map((m) => game(m)))).map((s) => [s.id, s.hue]));

	it('colors lines by their first move', () => {
		const h = hues(['e4 e5', 'e4 c5', 'd4 d5', 'd4 Nf6']);
		expect(h).toMatchObject({ e4: 'blue', 'e4 e5': 'blue', 'e4 c5': 'blue', d4: 'gold' });
	});

	it('colors them by the reply when nearly every game has the same first move', () => {
		const h = hues(['e4 e5', 'e4 e5', 'e4 c5', 'e4 c5']);
		expect(h).toMatchObject({ e4: 'blue', 'e4 e5': 'blue', 'e4 c5': 'gold' });
	});

	it('draws a move of every game as a whole ring', () => {
		const [e4] = sunburst(openingTree([game('e4 e5'), game('e4 c5')]));
		expect(e4.d.match(/M/g)).toHaveLength(2);
	});
});

it('numbers moves', () => {
	expect([numbered('e4', 1), numbered('e5', 2), numbered('Nf3', 3)]).toEqual([
		'1. e4',
		'1… e5',
		'2. Nf3'
	]);
});
