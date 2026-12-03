import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
	buildOf,
	deleteEngine,
	describeBuild,
	runsOn,
	findEngines,
	installEngine,
	probeEngine,
	Session,
	type SessionEvent
} from './engines';

const FAKE = 'tests/fixtures/fake-engine';
const BROKEN = 'tests/fixtures/broken-engine';
const options = { threads: 1, hash: 16, depth: 10, lines: 3 };
const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

const tempDir = () => mkdtempSync(join(tmpdir(), 'blunderproof-test-'));

/** A .tar.gz like a download page's, with the engine among other files. */
function archive(...files: string[]): Buffer {
	const folder = tempDir();
	execFileSync('mkdir', ['-p', join(folder, 'stockfish/src')]);
	execFileSync('sh', ['-c', `echo 'Read me' > ${join(folder, 'stockfish/README.md')}`]);
	for (const f of files) copyFileSync(f, join(folder, 'stockfish/src', f.split('/').pop()!));
	const out = join(folder, 'engine.tar.gz');
	execFileSync('tar', ['-czf', out, '-C', folder, 'stockfish']);
	return readFileSync(out);
}

/** The start of a Linux program for the processor `machine`. */
const elf = (machine: number) => {
	const header = Buffer.alloc(20);
	header.write('7f454c46020101', 'hex');
	header.writeUInt16LE(machine, 18);
	return header;
};

describe('engines', () => {
	it('tells what a program is built for, and whether it runs here', () => {
		const linuxX64 = buildOf(elf(0x3e))!;
		const linuxArm = buildOf(elf(0xb7))!;
		const macArm = buildOf(Buffer.from('cffaedfe0c000001', 'hex'))!;
		expect(linuxX64).toEqual({ system: 'linux', cpu: 'x64' });
		expect(linuxArm).toEqual({ system: 'linux', cpu: 'arm64' });
		expect(macArm).toEqual({ system: 'macos', cpu: 'arm64' });
		expect(buildOf(Buffer.from('#!/bin/sh\n'))).toEqual({ system: 'any' });
		expect(buildOf(Buffer.from('just text'))).toBeUndefined();

		expect(runsOn(linuxX64, { system: 'linux', cpu: 'x64' })).toBe(true);
		expect(runsOn(linuxArm, { system: 'linux', cpu: 'x64' })).toBe(false);
		expect(runsOn(macArm, { system: 'linux', cpu: 'arm64' })).toBe(false);
		expect(runsOn(linuxX64, { system: 'macos', cpu: 'arm64' })).toBe(false);
		expect(describeBuild(linuxArm)).toBe('Linux on ARM');
		expect(describeBuild(macArm)).toBe('macOS on Apple Silicon');
	});

	it('installs an uploaded program under the name it reports, and deletes it', async () => {
		const dir = tempDir();
		expect(await installEngine(dir, readFileSync(FAKE))).toEqual({
			engine: { id: 'fake-engine-1', name: 'Fake Engine 1' }
		});
		expect(await installEngine(dir, readFileSync(FAKE))).toEqual({
			engine: { id: 'fake-engine-1-2', name: 'Fake Engine 1' }
		});
		const engines = findEngines(dir);
		expect(engines.map((e) => e.id)).toEqual(['fake-engine-1', 'fake-engine-1-2']);
		expect(await probeEngine(engines[0])).toEqual({ name: 'Fake Engine 1' });

		await deleteEngine(dir, 'fake-engine-1');
		await deleteEngine(dir, '../../etc/passwd');
		expect(findEngines(dir).map((e) => e.id)).toEqual(['fake-engine-1-2']);
	});

	it('finds the engine in an archive, past programs that aren’t engines', async () => {
		const dir = tempDir();
		expect(await installEngine(dir, archive(BROKEN, FAKE))).toEqual({
			engine: { id: 'fake-engine-1', name: 'Fake Engine 1' }
		});
	});

	it('turns away uploads that aren’t engines, with the reason', async () => {
		const dir = tempDir();
		expect(await installEngine(dir, Buffer.from('just some text'))).toEqual({
			error: expect.stringContaining('not a program') as string
		});
		expect(await installEngine(dir, readFileSync(BROKEN))).toEqual({
			error: expect.stringContaining('exit code 3') as string
		});
		// A program for whatever this server isn't.
		const foreign =
			process.platform === 'darwin' ? elf(0x3e) : Buffer.from('cffaedfe0c000001', 'hex');
		expect(await installEngine(dir, Buffer.concat([foreign, Buffer.alloc(200)]))).toEqual({
			error: expect.stringContaining('but this server runs') as string
		});
		expect(await installEngine(dir, archive(BROKEN))).toEqual({
			error: expect.stringContaining('exit code 3') as string
		});
		expect(findEngines(dir)).toEqual([]);
	});

	it('analyses positions and reports the lines for each', async () => {
		const dir = tempDir();
		await installEngine(dir, readFileSync(FAKE));
		const [fake] = findEngines(dir);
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
