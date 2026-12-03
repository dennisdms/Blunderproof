import { describe, expect, it } from 'vitest';
import { findEngines, probeEngine, Session, type SessionEvent } from './engines';

const dir = 'tests/fixtures/engines';
const options = { threads: 1, hash: 16, depth: 10, lines: 3 };
const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

describe('engines', () => {
	it('finds the executables in the folder', () => {
		expect(findEngines(dir).map((e) => e.id)).toEqual(['broken', 'fake']);
		expect(findEngines('no/such/folder')).toEqual([]);
	});

	it('learns each engine’s name, or why it doesn’t start', async () => {
		const [broken, fake] = findEngines(dir);
		expect(await probeEngine(fake)).toEqual({ name: 'Fake Engine 1' });
		expect(await probeEngine(broken)).toEqual({
			error: expect.stringContaining('exit code 3') as string
		});
	});

	it('analyses positions and reports the lines for each', async () => {
		const fake = findEngines(dir).find((e) => e.id === 'fake')!;
		const events: SessionEvent[] = [];
		let closed = false;
		const session = new Session(
			fake,
			options,
			(e) => events.push(e),
			() => (closed = true)
		);
		session.analyse(START);
		await expect.poll(() => events.length).toBe(2);
		expect(events).toEqual([
			{ type: 'ready', name: 'Fake Engine 1' },
			{
				type: 'info',
				fen: START,
				line: 'info depth 12 multipv 1 score cp 35 nodes 1 pv e2e4 e7e5 g1f3'
			}
		]);
		session.close();
		await expect.poll(() => closed).toBe(true);
	});
});
