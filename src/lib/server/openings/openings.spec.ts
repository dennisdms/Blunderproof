import { describe, expect, it } from 'vitest';
import { openingOf } from '.';

describe('openingOf', () => {
	it('names the opening and counts the book moves', () => {
		const { opening, bookPlies } = openingOf(['e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'a6', 'Qh5', 'h5']);
		expect(opening?.name).toMatch(/^Ruy Lopez: Morphy Defense/);
		expect(bookPlies).toBe(6);
	});

	it('matches transpositions and knows nothing of odd first moves', () => {
		expect(openingOf(['Nf3', 'd5', 'd4']).opening?.eco).toBe('D02');
		expect(openingOf(['a3', 'h5', 'h3', 'a5'])).toMatchObject({ bookPlies: 1 });
	});
});
