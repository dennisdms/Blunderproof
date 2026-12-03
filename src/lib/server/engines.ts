import { execFile, spawn, type ChildProcessByStdio } from 'node:child_process';
import { accessSync, constants, readdirSync, statSync } from 'node:fs';
import {
	chmod,
	copyFile,
	lstat,
	mkdir,
	mkdtemp,
	open,
	readdir,
	rm,
	unlink,
	writeFile
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import type { Readable, Writable } from 'node:stream';
import { promisify } from 'node:util';

/*
 * Chess engines on the server: UCI programs uploaded into a folder, each analysis running its own
 * process.
 */

export interface Engine {
	/** The file's name, which is also how it's chosen. */
	id: string;
	path: string;
}

export interface EngineOptions {
	threads: number;
	/** Hash table size in MB. */
	hash: number;
	depth: number;
	lines: number;
}

const FILE_NAME = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;
const PROBE_TIMEOUT_MS = 5000;

/** Every engine in `dir`, by name. */
export function findEngines(dir: string): Engine[] {
	let names: string[];
	try {
		names = readdirSync(dir);
	} catch {
		return [];
	}
	return names
		.filter((n) => FILE_NAME.test(n))
		.sort()
		.flatMap((id) => {
			const path = resolve(dir, id);
			try {
				if (!statSync(path).isFile()) return [];
				accessSync(path, constants.X_OK);
				return [{ id, path }];
			} catch {
				return [];
			}
		});
}

// What the system says when a program is built for another kind of computer.
const FOREIGN = new Set(['ENOEXEC', 'EBADARCH', 'EBADEXEC']);

/** Why a program couldn't be started, in words. */
const startError = (e: NodeJS.ErrnoException) =>
	FOREIGN.has(e.code ?? '') ? 'It’s built for another system than this server’s.' : e.message;

/** An engine process, read line by line. */
class UciProcess {
	#child: ChildProcessByStdio<Writable, Readable, null> | undefined;
	#closed = false;

	constructor(path: string, online: (line: string) => void, onexit: (error?: string) => void) {
		let child;
		try {
			child = spawn(path, [], { stdio: ['pipe', 'pipe', 'ignore'] });
		} catch (e) {
			// Some failures, like a program for another system, are thrown rather than reported.
			this.#closed = true;
			queueMicrotask(() => onexit(startError(e as NodeJS.ErrnoException)));
			return;
		}
		this.#child = child;
		createInterface({ input: child.stdout }).on('line', online);
		// Writing to an engine that just quit fails; its exit is reported below.
		child.stdin.on('error', () => {});
		child.on('error', (e: NodeJS.ErrnoException) => {
			this.#closed = true;
			onexit(startError(e));
		});
		child.on('exit', (code) => {
			const killed = this.#closed;
			this.#closed = true;
			onexit(killed || code === 0 ? undefined : `It stopped with exit code ${code}.`);
		});
	}

	send(command: string) {
		if (!this.#closed) this.#child?.stdin.write(`${command}\n`);
	}

	kill() {
		if (this.#closed) return;
		this.send('quit');
		this.#closed = true;
		this.#child?.kill();
	}
}

type Probe = { name: string } | { error: string };

/** Starts the engine to learn the name it gives itself, or why it doesn't work. */
function runProbe(engine: Engine): Promise<Probe> {
	return new Promise<Probe>((done) => {
		let name: string | undefined;
		const proc = new UciProcess(
			engine.path,
			(line) => {
				if (line.startsWith('id name ')) name = line.slice('id name '.length).trim();
				else if (line.trim() === 'uciok') {
					done({ name: name ?? engine.id });
					clearTimeout(timer);
					proc.kill();
				}
			},
			(error) => {
				clearTimeout(timer);
				done({ error: error ?? 'It quit before answering. Is it a UCI chess engine?' });
			}
		);
		const timer = setTimeout(() => {
			done({ error: 'It didn’t answer. Is it a UCI chess engine?' });
			proc.kill();
		}, PROBE_TIMEOUT_MS);
		proc.send('uci');
	});
}

const probes = new Map<string, Promise<Probe>>();

/** Like `runProbe`, remembered until the file changes. */
export function probeEngine(engine: Engine): Promise<Probe> {
	let key: string;
	try {
		key = `${engine.path}:${statSync(engine.path).mtimeMs}`;
	} catch {
		return Promise.resolve({ error: 'The engine’s file is gone.' });
	}
	const known = probes.get(key);
	if (known) return known;
	const probe = runProbe(engine);
	probes.set(key, probe);
	return probe;
}

const run = promisify(execFile);

/** What a program is built for: an operating system and processor, or anywhere for a script. */
export interface Build {
	system: 'linux' | 'macos' | 'any';
	/** Missing for scripts, and for macOS programs built for several processors. */
	cpu?: 'x64' | 'arm64' | 'other';
}

const ELF_CPUS: Record<number, Build['cpu']> = { 0x3e: 'x64', 0xb7: 'arm64' };
const MACH_CPUS: Record<number, Build['cpu']> = { 0x01000007: 'x64', 0x0100000c: 'arm64' };

/** What the file is built for, from its first bytes; undefined when it isn't a program. */
export function buildOf(header: Buffer): Build | undefined {
	const magic = header.subarray(0, 4).toString('hex');
	if (magic === '7f454c46' && header.length >= 20) {
		return { system: 'linux', cpu: ELF_CPUS[header.readUInt16LE(18)] ?? 'other' };
	}
	if ((magic === 'cffaedfe' || magic === 'cefaedfe') && header.length >= 8) {
		return { system: 'macos', cpu: MACH_CPUS[header.readUInt32LE(4)] ?? 'other' };
	}
	if (magic === 'feedface' || magic === 'feedfacf') return { system: 'macos', cpu: 'other' };
	if (magic === 'cafebabe') return { system: 'macos' };
	if (header.subarray(0, 2).toString() === '#!') return { system: 'any' };
	return undefined;
}

/** The server's system, as a build. */
export const serverBuild = (): Build => ({
	system: process.platform === 'darwin' ? 'macos' : 'linux',
	cpu: process.arch === 'x64' || process.arch === 'arm64' ? process.arch : 'other'
});

/** Whether a program built for `build` can run on `server`. */
export function runsOn(build: Build, server: Build = serverBuild()): boolean {
	if (build.system === 'any') return true;
	if (build.system !== server.system) return false;
	// Apple Silicon Macs can run Intel programs, so macOS ones are left for starting them to tell.
	return build.system === 'macos' || build.cpu === server.cpu;
}

/** Like "Linux on ARM" or "macOS on Apple Silicon". */
export function describeBuild(build: Build): string {
	const system = build.system === 'macos' ? 'macOS' : 'Linux';
	if (!build.cpu || build.system === 'any') return system;
	const cpu =
		build.cpu === 'x64'
			? build.system === 'macos'
				? 'Intel'
				: 'x86-64'
			: build.cpu === 'arm64'
				? build.system === 'macos'
					? 'Apple Silicon'
					: 'ARM'
				: 'another processor';
	return `${system} on ${cpu}`;
}

async function readBuild(path: string): Promise<Build | undefined> {
	const file = await open(path);
	try {
		const { buffer, bytesRead } = await file.read(Buffer.alloc(20), 0, 20, 0);
		return buildOf(buffer.subarray(0, bytesRead));
	} finally {
		await file.close();
	}
}

const isArchive = (data: Buffer) =>
	data.subarray(0, 2).toString('hex') === '1f8b' || // gzip
	data.subarray(0, 3).toString() === 'BZh' ||
	data.subarray(0, 6).toString('hex') === 'fd377a585a00' || // xz
	data.subarray(0, 4).toString('hex') === '504b0304' || // zip
	data.subarray(257, 262).toString() === 'ustar';

/** Every regular file below `dir`, skipping links. */
async function filesIn(dir: string): Promise<string[]> {
	const found: string[] = [];
	for (const entry of await readdir(dir, { withFileTypes: true })) {
		const path = join(dir, entry.name);
		if (entry.isDirectory()) found.push(...(await filesIn(path)));
		else if (entry.isFile()) found.push(path);
	}
	return found;
}

const slug = (name: string) =>
	name
		.toLowerCase()
		.replace(/[^a-z0-9.]+/g, '-')
		.replace(/^[^a-z0-9]+|-+$/g, '') || 'engine';

/**
 * Adds an engine from an upload: the program itself, or an archive with it inside, like the ones
 * on Stockfish's download page. It's kept only if it answers as a UCI engine.
 */
export async function installEngine(
	dir: string,
	data: Buffer
): Promise<{ engine: { id: string; name: string } } | { error: string }> {
	const work = await mkdtemp(join(tmpdir(), 'blunderproof-engine-'));
	try {
		const upload = join(work, 'upload');
		await writeFile(upload, data);
		let files: string[];
		if (isArchive(data)) {
			const unpacked = join(work, 'unpacked');
			await mkdir(unpacked);
			try {
				await run('tar', ['-xf', upload, '-C', unpacked]);
			} catch {
				return {
					error: 'The archive couldn’t be unpacked. Upload a .tar file, or the program itself.'
				};
			}
			files = await filesIn(unpacked);
		} else files = [upload];
		const programs: { path: string; build: Build }[] = [];
		for (const path of files) {
			const build = await readBuild(path);
			if (build) programs.push({ path, build });
		}
		if (programs.length === 0) {
			return {
				error:
					'That’s not a program, or an archive with one inside. Upload the engine you downloaded.'
			};
		}
		const candidates = programs.filter((p) => runsOn(p.build)).map((p) => p.path);
		if (candidates.length === 0) {
			return {
				error: `It’s built for ${describeBuild(programs[0].build)}, but this server runs ${describeBuild(serverBuild())}. Download the build for ${describeBuild(serverBuild())}.`
			};
		}

		// The engine is usually the biggest program in an archive; scripts and tools come with it.
		const sizes = new Map(
			await Promise.all(candidates.map(async (c) => [c, (await lstat(c)).size] as const))
		);
		candidates.sort((a, b) => sizes.get(b)! - sizes.get(a)!);
		let error = '';
		for (const candidate of candidates) {
			await chmod(candidate, 0o755);
			const probe = await runProbe({ id: 'engine', path: candidate });
			if ('error' in probe) {
				error ||= probe.error;
				continue;
			}
			await mkdir(dir, { recursive: true });
			const taken = new Set(readdirSync(dir));
			const base = slug(probe.name);
			let id = base;
			for (let n = 2; taken.has(id); n++) id = `${base}-${n}`;
			await copyFile(candidate, join(dir, id));
			await chmod(join(dir, id), 0o755);
			return { engine: { id, name: probe.name } };
		}
		return { error: `That isn’t a working chess engine. ${error}` };
	} finally {
		await rm(work, { recursive: true, force: true });
	}
}

/** Removes an engine; analyses already running with it carry on until they stop. */
export async function deleteEngine(dir: string, id: string) {
	const engine = findEngines(dir).find((e) => e.id === id);
	if (engine) await unlink(engine.path);
}

export type SessionEvent =
	| { type: 'ready'; name: string }
	| { type: 'info'; fen: string; line: string }
	| { type: 'failed'; error: string };

/**
 * One engine process analysing positions one at a time. A new position stops the search
 * that's running; its output is dropped until the engine confirms it stopped.
 */
export class Session {
	readonly id = crypto.randomUUID();
	#proc: UciProcess;
	#name: string;
	#ready = false;
	#searching = false;
	#current: string | undefined;
	#next: string | undefined;

	constructor(
		engine: Engine,
		private options: EngineOptions,
		private emit: (event: SessionEvent) => void,
		onclose: () => void
	) {
		this.#name = engine.id;
		this.#proc = new UciProcess(
			engine.path,
			(line) => this.#read(line.trim()),
			(error) => {
				if (error) this.emit({ type: 'failed', error: `The engine stopped. ${error}` });
				onclose();
			}
		);
		this.#proc.send('uci');
	}

	analyse(fen: string) {
		this.#next = fen;
		if (!this.#ready) return;
		if (this.#searching) this.#proc.send('stop');
		else this.#go();
	}

	close() {
		this.#proc.kill();
	}

	#go() {
		const fen = this.#next;
		if (!fen) return;
		this.#next = undefined;
		this.#current = fen;
		this.#searching = true;
		this.#proc.send(`position fen ${fen}`);
		this.#proc.send(`go depth ${this.options.depth}`);
	}

	#read(line: string) {
		if (line.startsWith('id name ')) this.#name = line.slice('id name '.length);
		else if (line === 'uciok') {
			this.#proc.send(`setoption name Threads value ${this.options.threads}`);
			this.#proc.send(`setoption name Hash value ${this.options.hash}`);
			this.#proc.send(`setoption name MultiPV value ${this.options.lines}`);
			this.#proc.send('isready');
		} else if (line === 'readyok' && !this.#ready) {
			this.#ready = true;
			this.emit({ type: 'ready', name: this.#name });
			this.#go();
		} else if (line.startsWith('bestmove')) {
			this.#searching = false;
			this.#go();
		} else if (line.startsWith('info ') && line.includes(' pv ') && this.#current && !this.#next) {
			this.emit({ type: 'info', fen: this.#current, line });
		}
	}
}

/** Analyses running now, to post positions to and to cap how many engines run at once. */
export const sessions = new Map<string, Session>();
export const MAX_SESSIONS = 4;
