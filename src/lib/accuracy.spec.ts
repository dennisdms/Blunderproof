import { describe, expect, it } from 'vitest';
import { accuracyPoints } from './accuracy';

const games = (n: number) =>
	Array.from({ length: n }, (_, i) => ({
		id: `g${i}`,
		opponent: `o${i}`,
		playedAt: new Date(2024, 0, i + 1),
		accuracy: i % 2 ? 90 : 70
	}));

describe('accuracyPoints', () => {
	it('has a point for each of a few games', () => {
		const points = accuracyPoints(games(60));
		expect(points).toHaveLength(60);
		expect(points[1]).toMatchObject({ id: 'g1', label: 'o1', accuracy: 90 });
	});

	it('averages many in groups, leaving none out', () => {
		const points = accuracyPoints(games(120));
		expect(points).toHaveLength(30);
		expect(points[0]).toEqual({
			label: '4 games',
			from: new Date(2024, 0, 1),
			to: new Date(2024, 0, 4),
			accuracy: 80
		});
		const uneven = accuracyPoints(games(61));
		expect(uneven.reduce((n, p) => n + parseInt(p.label), 0)).toBe(61);
	});
});
