import { describe, expect, it } from 'vitest';
import { openDb } from './db/open';
import { addEngine, checkEngineFiles, deleteEngine, getEngineFile, listEngines } from './engines';

const file = (name: string, text = 'x') => ({ name, data: Buffer.from(text) });

describe('engines', () => {
	it('starts from the one .js file', () => {
		expect(checkEngineFiles(['sf.js', 'sf.wasm'])).toEqual({ entry: 'sf.js' });
		expect(checkEngineFiles(['sf.wasm'])).toHaveProperty('error');
		expect(checkEngineFiles(['a.js', 'b.js'])).toHaveProperty('error');
		expect(checkEngineFiles([])).toHaveProperty('error');
	});

	it('rejects file names that could leave the engine’s folder', () => {
		expect(checkEngineFiles(['../sf.js'])).toHaveProperty('error');
		expect(checkEngineFiles(['.sf.js'])).toHaveProperty('error');
	});

	it('stores, serves and deletes an engine’s files', () => {
		const db = openDb(':memory:');
		const added = addEngine(db, 'Stockfish', [file('sf.js', 'worker'), file('sf.wasm', 'wasm!')]);
		if (!('engine' in added)) throw new Error(added.error);
		const id = added.engine.id;

		expect(listEngines(db)).toEqual([
			{
				id,
				name: 'Stockfish',
				entry: 'sf.js',
				files: [
					{ name: 'sf.js', size: 6 },
					{ name: 'sf.wasm', size: 5 }
				]
			}
		]);
		expect(getEngineFile(db, id, 'sf.wasm')?.data.toString()).toBe('wasm!');
		expect(getEngineFile(db, id, 'other.js')).toBeUndefined();

		deleteEngine(db, id);
		expect(listEngines(db)).toEqual([]);
		expect(getEngineFile(db, id, 'sf.js')).toBeUndefined();
	});
});
