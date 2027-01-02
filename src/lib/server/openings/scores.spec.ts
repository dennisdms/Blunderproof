import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { Engine } from '../engines';
import { scoreMoves } from './scores';

const engine = (program: string): Engine => ({
	id: program,
	name: program,
	kind: 'search',
	program: resolve('tests/fixtures', program),
	args: [],
	dir: resolve('tests/fixtures'),
	home: resolve('tests/fixtures')
});
const options = { threads: 1, hash: 16 };
/** Black to move, who can castle. */
const FEN = 'rnbqk2r/ppppbppp/5n2/4p3/4P3/5N2/PPPPBPPP/RNBQK2R b KQkq - 0 1';

describe('scoreMoves', () => {
	it('gives each legal move its score, from White’s side', async () => {
		expect(await scoreMoves(engine('fake-engine'), options, FEN, ['O-O', 'd6', 'Qh1'])).toEqual({
			'O-O': { cp: -30 },
			d6: { cp: -20 }
		});
		expect(await scoreMoves(engine('fake-engine'), options, FEN, ['Qh1'])).toEqual({});
	});

	it('stops when aborted', async () => {
		const controller = new AbortController();
		const scores = scoreMoves(engine('slow-engine'), options, FEN, ['d6'], controller.signal);
		controller.abort();
		await expect(scores).rejects.toThrow();
	});
});
