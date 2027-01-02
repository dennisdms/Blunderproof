import { describe, expect, it } from 'vitest';
import { makeOpenings } from '../../../../tests/fixtures/openings';
import { bookAt, openingOf } from '.';
import { openPlayed, playedFrom } from './played';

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

describe('bookAt', () => {
	const sans = (moves: string) => bookAt(moves.split(' ').filter(Boolean))!.moves.map((m) => m.san);

	it('gives the known moves, those with the most named lines first', () => {
		expect(bookAt([])!.opening).toBeUndefined();
		expect(sans('').slice(0, 4)).toEqual(['e4', 'd4', 'c4', 'Nf3']);
		const { opening, moves } = bookAt(['e4', 'e5', 'Nf3'])!;
		expect(opening).toEqual({ eco: 'C40', name: "King's Knight Opening" });
		expect(moves[0].san).toBe('Nc6');
		expect(moves).toContainEqual({ san: 'd6', opening: { eco: 'C41', name: 'Philidor Defense' } });
	});

	it('knows castling, and moves that get into a line another way', () => {
		expect(sans('e4 e5 Nf3 Nc6 Bb5 Nf6')).toContain('O-O');
		expect(sans('Nf3 d5')).toContain('d4');
	});

	it('puts the moves played first, with how often they are, and keeps the other named ones', () => {
		const played = openPlayed(makeOpenings());
		const start = bookAt([], played)!.moves;
		expect(start).toHaveLength(20);
		expect(start.slice(0, 4).map((m) => [m.san, m.share])).toEqual([
			['e4', 60],
			['d4', 39.5],
			['Nf3', 0.5],
			['c4', undefined]
		]);
		const caroKann = 'e4 c6 d4 d5 e5 Bf5 Nf3 e6'.split(' ');
		expect(bookAt(caroKann)!.moves).toEqual([]);
		expect(bookAt(caroKann, played)!.moves).toEqual([
			{ san: 'Be2', share: 90 },
			{ san: 'c3', share: 10 }
		]);
		const ruyLopez = 'e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6'.split(' ');
		expect(bookAt(ruyLopez, played)!.moves[0]).toMatchObject({ san: 'O-O', share: 80 });
		expect(playedFrom('/no/such/file')).toBeUndefined();
	});

	it('keeps the last name once out of book', () => {
		expect(bookAt(['e4', 'e5', 'Nf3', 'a6', 'h4', 'h5'])).toEqual({
			opening: { eco: 'C40', name: "King's Knight Opening" },
			moves: []
		});
	});

	it('turns down illegal moves', () => {
		expect(bookAt(['e4', 'Ke7'])).toBeUndefined();
	});
});
