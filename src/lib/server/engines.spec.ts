import { copyFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { makeCatalog } from '../../../tests/fixtures/catalog';
import { CATALOG, loadCatalog, serverPlatform, type Preset } from './catalog';
import {
	atRating,
	availability,
	deleteEngine,
	findEngines,
	installPreset,
	probeEngine,
	Session,
	type SessionEvent
} from './engines';

const catalog = loadCatalog(makeCatalog());
const preset = (id: string) => catalog.presets.find((p) => p.id === id)!;
const platform = 'linux-x64';
const options = { threads: 1, hash: 16, depth: 10, lines: 3 };
const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const tempDir = () => mkdtempSync(join(tmpdir(), 'blunderproof-test-'));

async function events(engine: ReturnType<typeof findEngines>[number], count: number) {
	const seen: SessionEvent[] = [];
	let closed = false;
	const session = new Session(
		engine,
		options,
		(e) => seen.push(e),
		() => (closed = true)
	);
	session.analyse(START);
	await expect.poll(() => seen.length).toBeGreaterThanOrEqual(count);
	session.close();
	await expect.poll(() => closed).toBe(true);
	return seen;
}

describe('catalog', () => {
	it('names the server’s system', () => {
		expect(serverPlatform('darwin', 'arm64')).toBe('macos-arm64');
		expect(serverPlatform('linux', 'x64')).toBe('linux-x64');
		expect(serverPlatform('win32', 'x64')).toBeUndefined();
	});

	it('pins every download and says which builds exist', () => {
		const downloads = CATALOG.presets.flatMap((p: Preset) => [
			...Object.values(p.builds ?? {}),
			...Object.values(p.networks ?? {})
		]);
		for (const d of downloads) expect(d.sha256).toMatch(/^[0-9a-f]{64}$/);
		const sf16 = CATALOG.presets.find((p) => p.id === 'stockfish-16')!;
		expect(availability(sf16, CATALOG, 'linux-x64')).toEqual({ ok: true });
		expect(availability(sf16, CATALOG, 'linux-arm64')).toMatchObject({ ok: false });
		const maia = CATALOG.presets.find((p) => p.id === 'maia')!;
		expect(Object.keys(maia.networks!)).toHaveLength(9);
		expect(availability(maia, CATALOG, 'macos-arm64')).toEqual({ ok: true });
	});
});

describe('engines', () => {
	it('installs a search engine from its archive, analyses with it, and deletes it', async () => {
		const dir = tempDir();
		const installed = await installPreset(dir, preset('fake-stockfish'), catalog, platform);
		expect(installed).toMatchObject({ engine: { id: 'fake-stockfish', name: 'Fake Stockfish' } });
		const [engine] = findEngines(dir);
		expect(engine).toMatchObject({ id: 'fake-stockfish', kind: 'search', program: 'engine' });
		expect(await probeEngine(engine)).toEqual({ name: 'Fake Stockfish' });
		expect(await installPreset(dir, preset('fake-stockfish'), catalog, platform)).toEqual({
			error: 'Fake Stockfish is already installed.'
		});

		expect(await events(engine, 3)).toEqual([
			{ type: 'ready', name: 'Fake Stockfish' },
			{
				type: 'info',
				fen: START,
				line: 'info depth 12 multipv 1 score cp 35 nodes 1 pv e2e4 e7e5 g1f3'
			},
			{ type: 'done', fen: START }
		]);

		await deleteEngine(dir, 'fake-stockfish');
		await deleteEngine(dir, '..');
		expect(findEngines(dir)).toEqual([]);
	});

	it('installs Maia with Lc0 and a network per rating, and reports how likely each move is', async () => {
		const dir = tempDir();
		await installPreset(dir, preset('fake-maia'), catalog, platform);
		const [maia] = findEngines(dir);
		expect(maia).toMatchObject({ kind: 'human', ratings: [1100, 1500] });
		const lines = async (rating?: number) =>
			(await events(atRating(maia, rating), 4)).flatMap((e) => (e.type === 'info' ? [e.line] : []));

		const at1500 = await lines(1500);
		expect(at1500.every((l) => l.startsWith('info string '))).toBe(true);
		expect(at1500.some((l) => l.includes('e2e4') && l.includes('(P: 41.20%)'))).toBe(true);
		expect((await lines(1100)).some((l) => l.includes('(P: 62.50%)'))).toBe(true);
		// A rating it has no network for falls back to its usual one.
		expect((await lines(2500)).some((l) => l.includes('(P: 41.20%)'))).toBe(true);
	});

	it('refuses tampered downloads and engines that don’t run, keeping nothing', async () => {
		const dir = tempDir();
		expect(await installPreset(dir, preset('tampered-0'), catalog, platform)).toEqual({
			error: expect.stringContaining('doesn’t match the expected file') as string
		});
		expect(await installPreset(dir, preset('broken-0'), catalog, platform)).toEqual({
			error: expect.stringContaining('exit code 3') as string
		});
		expect(await installPreset(dir, preset('fake-stockfish'), catalog, undefined)).toEqual({
			error: expect.stringContaining('no build') as string
		});
		expect(findEngines(dir)).toEqual([]);
	});

	it('keeps programs uploaded before engines had folders, and deletes only them', async () => {
		const dir = tempDir();
		await installPreset(dir, preset('fake-stockfish'), catalog, platform);
		copyFileSync('tests/fixtures/fake-engine', join(dir, 'stockfish-19'));
		const engines = findEngines(dir);
		expect(engines.map((e) => [e.id, e.kind])).toEqual([
			['fake-stockfish', 'search'],
			['stockfish-19', 'search']
		]);
		expect(await probeEngine(engines[1])).toEqual({ name: 'stockfish-19' });
		await deleteEngine(dir, 'stockfish-19');
		expect(findEngines(dir).map((e) => e.id)).toEqual(['fake-stockfish']);
	});
});
