import { execFile, spawn, type ChildProcessByStdio } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
	accessSync,
	constants,
	createReadStream,
	createWriteStream,
	readdirSync,
	readFileSync,
	statSync
} from 'node:fs';
import { chmod, copyFile, mkdir, mkdtemp, rename, rm, writeFile } from 'node:fs/promises';
import { delimiter, isAbsolute, join, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { Readable, type Writable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import type { ReadableStream as WebReadableStream } from 'node:stream/web';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import {
	describePlatform,
	type Catalog,
	type Download,
	type EngineKind,
	type Platform,
	type Preset
} from './catalog';

/*
 * Chess engines on the server, installed from the catalog into a folder each, with an
 * `engine.json` saying how to run them. Each analysis runs its own engine process.
 */

/** What `engine.json` holds. */
interface Manifest {
	name: string;
	kind: EngineKind;
	/** Relative to the engine's folder, or absolute for a program the server already has. */
	program: string;
	args: string[];
	/** For Maia: the ratings it has a network for, as `maia-<rating>.pb.gz` in its folder. */
	ratings?: number[];
}

export interface Engine extends Manifest {
	/** The folder's name, which is also the preset's id. */
	id: string;
	/** The folder it runs in. */
	dir: string;
	/** What deleting it removes: its folder, or the program uploaded before engines had folders. */
	home: string;
}

export interface EngineOptions {
	threads: number;
	/** Hash table size in MB. */
	hash: number;
	depth: number;
	lines: number;
	/** Only look at these moves, as UCI. */
	moves?: string[];
}

const ID = /^[a-z0-9][a-z0-9.-]*$/;
const PROBE_TIMEOUT_MS = 10_000;

/** Every engine installed in `dir`. */
export function findEngines(dir: string): Engine[] {
	let names: string[];
	try {
		names = readdirSync(dir);
	} catch {
		return [];
	}
	return names
		.filter((n) => ID.test(n))
		.sort()
		.flatMap((id): Engine[] => {
			const home = resolve(dir, id);
			try {
				if (statSync(home).isFile()) {
					// A program uploaded before engines were installed from the catalog.
					accessSync(home, constants.X_OK);
					return [{ id, name: id, kind: 'search', program: home, args: [], dir, home }];
				}
				const m = JSON.parse(readFileSync(join(home, 'engine.json'), 'utf8')) as Manifest;
				return [{ id, dir: home, home, ...m }];
			} catch {
				return [];
			}
		});
}

/** `name` on the server's PATH, if it's there. */
export function onPath(name: string): string | undefined {
	for (const folder of (process.env.PATH ?? '').split(delimiter)) {
		const path = join(folder, name);
		try {
			accessSync(path, constants.X_OK);
			return path;
		} catch {
			// Not in this folder.
		}
	}
}

/** Whether a preset can be installed here, or why not. */
export function availability(
	preset: Preset,
	catalog: Catalog,
	platform: Platform | undefined
): { ok: true } | { ok: false; reason: string } {
	if (preset.kind === 'search') {
		return platform && preset.builds?.[platform]
			? { ok: true }
			: { ok: false, reason: `There’s no build for ${describePlatform(platform)}.` };
	}
	return (platform && catalog.lc0[platform]) || onPath('lc0')
		? { ok: true }
		: {
				ok: false,
				reason: `Maia runs in Lc0, which has no download for ${describePlatform(platform)}. Install lc0 on the server to use it.`
			};
}

/** How much installing a preset downloads, in bytes. */
export function downloadSize(preset: Preset, catalog: Catalog, platform: Platform | undefined) {
	if (preset.kind === 'search') return (platform && preset.builds?.[platform]?.size) || 0;
	const lc0 = platform && !onPath('lc0') ? (catalog.lc0[platform]?.size ?? 0) : 0;
	return Object.values(preset.networks ?? {}).reduce((sum, d) => sum + d.size, lc0);
}

// What the system says when a program is built for another kind of computer.
const FOREIGN = new Set(['ENOEXEC', 'EBADARCH', 'EBADEXEC']);

/** Why a program couldn't be started, in words. */
const startError = (e: NodeJS.ErrnoException) =>
	FOREIGN.has(e.code ?? '') ? 'It’s built for another system than this server’s.' : e.message;

const programPath = (engine: Engine) =>
	isAbsolute(engine.program) ? engine.program : join(engine.dir, engine.program);

/** An engine process, read line by line. */
class UciProcess {
	#child: ChildProcessByStdio<Writable, Readable, null> | undefined;
	#closed = false;

	constructor(engine: Engine, online: (line: string) => void, onexit: (error?: string) => void) {
		let child;
		try {
			child = spawn(programPath(engine), engine.args, {
				cwd: engine.dir,
				stdio: ['pipe', 'pipe', 'ignore']
			});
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
		child.on('exit', (code, signal) => {
			const killed = this.#closed;
			this.#closed = true;
			if (killed || code === 0) onexit();
			else onexit(signal ? `It crashed (${signal}).` : `It stopped with exit code ${code}.`);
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

/** Starts the engine to check it answers as a UCI engine. */
function runProbe(engine: Engine): Promise<Probe> {
	return new Promise<Probe>((done) => {
		const proc = new UciProcess(
			engine,
			(line) => {
				if (line.trim() === 'uciok') {
					done({ name: engine.name });
					clearTimeout(timer);
					proc.kill();
				}
			},
			(error) => {
				clearTimeout(timer);
				done({ error: error ?? 'It quit before answering.' });
			}
		);
		const timer = setTimeout(() => {
			done({ error: 'It didn’t answer.' });
			proc.kill();
		}, PROBE_TIMEOUT_MS);
		proc.send('uci');
	});
}

const probes = new Map<string, Promise<Probe>>();

/** Whether the engine starts, remembered until its folder changes. */
export function probeEngine(engine: Engine): Promise<Probe> {
	let key: string;
	try {
		const home = statSync(engine.home);
		key = `${engine.home}:${(home.isFile() ? home : statSync(join(engine.home, 'engine.json'))).mtimeMs}`;
	} catch {
		return Promise.resolve({ error: 'The engine’s files are gone.' });
	}
	const known = probes.get(key);
	if (known) return known;
	const probe = runProbe(engine);
	probes.set(key, probe);
	return probe;
}

const run = promisify(execFile);

/** Downloads to `path`, refusing anything that isn't exactly the file expected. */
async function download(from: Download, path: string) {
	const hash = createHash('sha256');
	let size = 0;
	const body = from.url.startsWith('file:')
		? createReadStream(fileURLToPath(from.url))
		: await fetch(from.url).then((res) => {
				if (!res.ok || !res.body) throw new Error(`The download failed (HTTP ${res.status}).`);
				return Readable.fromWeb(res.body as WebReadableStream);
			});
	await pipeline(
		body,
		async function* (chunks: AsyncIterable<Buffer>) {
			for await (const chunk of chunks) {
				size += chunk.length;
				if (size > from.size) throw new Error('The download is bigger than expected.');
				hash.update(chunk);
				yield chunk;
			}
		},
		createWriteStream(path)
	);
	if (hash.digest('hex') !== from.sha256) {
		throw new Error('The download doesn’t match the expected file, so it wasn’t used.');
	}
}

/** Presets being installed now, by id, with their names. */
const installing = new Map<string, string>();

/** Downloads a preset from the catalog, checks it runs, and adds it to `dir`. */
export async function installPreset(
	dir: string,
	preset: Preset,
	catalog: Catalog,
	platform: Platform | undefined
): Promise<{ engine: Engine } | { error: string }> {
	const available = availability(preset, catalog, platform);
	if (!available.ok) return { error: available.reason };
	if (installing.has(preset.id)) return { error: `${preset.name} is already being installed.` };
	if (findEngines(dir).some((e) => e.id === preset.id)) {
		return { error: `${preset.name} is already installed.` };
	}
	installing.set(preset.id, preset.name);
	await mkdir(dir, { recursive: true });
	// A dot keeps the half-made folder out of the list; it's in `dir` so it can be renamed into place.
	const work = await mkdtemp(join(dir, '.installing-'));
	try {
		const folder = join(work, preset.id);
		await mkdir(folder);
		let manifest: Manifest;
		if (preset.kind === 'search') {
			const build = preset.builds![platform!]!;
			const file = join(work, 'download');
			await download(build, file);
			if (build.program) {
				const unpacked = join(work, 'unpacked');
				await mkdir(unpacked);
				await run('tar', ['-xf', file, '-C', unpacked]);
				await copyFile(join(unpacked, build.program), join(folder, 'engine'));
			} else await copyFile(file, join(folder, 'engine'));
			await chmod(join(folder, 'engine'), 0o755);
			manifest = { name: preset.name, kind: preset.kind, program: 'engine', args: [] };
		} else {
			const lc0 = onPath('lc0');
			if (!lc0) {
				await download(catalog.lc0[platform!]!, join(folder, 'lc0'));
				await chmod(join(folder, 'lc0'), 0o755);
			}
			const ratings = Object.keys(preset.networks ?? {})
				.map(Number)
				.sort((a, b) => a - b);
			for (const rating of ratings) {
				await download(preset.networks![rating], join(folder, `maia-${rating}.pb.gz`));
			}
			manifest = {
				name: preset.name,
				kind: preset.kind,
				program: lc0 ?? 'lc0',
				args: [`--weights=maia-${ratings[Math.floor(ratings.length / 2)]}.pb.gz`],
				ratings
			};
		}
		await writeFile(join(folder, 'engine.json'), JSON.stringify(manifest, null, '\t'));

		const engine: Engine = { id: preset.id, dir: folder, home: folder, ...manifest };
		const probe = await runProbe(engine);
		if ('error' in probe)
			return { error: `${preset.name} downloaded, but doesn’t run here. ${probe.error}` };
		await rename(folder, join(dir, preset.id));
		return { engine: { ...engine, dir: join(dir, preset.id), home: join(dir, preset.id) } };
	} catch (e) {
		return { error: `${preset.name} couldn’t be installed. ${(e as Error).message}` };
	} finally {
		installing.delete(preset.id);
		await rm(work, { recursive: true, force: true });
	}
}

export const isInstalling = (id: string) => installing.has(id);

/** The engines being installed now. */
export const installingEngines = () => [...installing].map(([id, name]) => ({ id, name }));

/** The engine set to play like players at `rating`, when it has a network for it. */
export const atRating = (engine: Engine, rating: number | undefined): Engine =>
	rating !== undefined && engine.ratings?.includes(rating)
		? { ...engine, args: [`--weights=maia-${rating}.pb.gz`] }
		: engine;

/** Removes an engine; analyses already running with it carry on until they stop. */
export async function deleteEngine(dir: string, id: string) {
	const engine = findEngines(dir).find((e) => e.id === id);
	if (engine) await rm(engine.home, { recursive: true, force: true });
}

export type SessionEvent =
	| { type: 'ready' }
	| { type: 'info'; fen: string; line: string }
	/** The search of a position finished, without being stopped for another one. */
	| { type: 'done'; fen: string }
	| { type: 'failed'; error: string };

/**
 * One engine process analysing positions one at a time. A new position stops the search
 * that's running; its output is dropped until the engine confirms it stopped.
 *
 * Search engines search each position to a depth and report their best lines. Human-like
 * engines (Maia in Lc0) look at the position once and report how likely each move is.
 */
export class Session {
	readonly id = crypto.randomUUID();
	#proc: UciProcess;
	#ready = false;
	#searching = false;
	#current: string | undefined;
	#next: string | undefined;

	constructor(
		private engine: Engine,
		private options: EngineOptions,
		private emit: (event: SessionEvent) => void,
		onclose: () => void
	) {
		this.#proc = new UciProcess(
			engine,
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
		const { depth, moves } = this.options;
		const only = moves ? ` searchmoves ${moves.join(' ')}` : '';
		this.#proc.send(this.engine.kind === 'human' ? 'go nodes 1' : `go depth ${depth}${only}`);
	}

	#read(line: string) {
		if (line === 'uciok') {
			if (this.engine.kind === 'human') {
				this.#proc.send('setoption name VerboseMoveStats value true');
			} else {
				this.#proc.send(`setoption name Threads value ${this.options.threads}`);
				this.#proc.send(`setoption name Hash value ${this.options.hash}`);
				this.#proc.send(`setoption name MultiPV value ${this.options.lines}`);
			}
			this.#proc.send('isready');
		} else if (line === 'readyok' && !this.#ready) {
			this.#ready = true;
			this.emit({ type: 'ready' });
			this.#go();
		} else if (line.startsWith('bestmove')) {
			this.#searching = false;
			if (this.#current && !this.#next) this.emit({ type: 'done', fen: this.#current });
			this.#go();
		} else if (line.startsWith('info ') && this.#current && !this.#next) {
			const wanted =
				this.engine.kind === 'human' ? line.startsWith('info string ') : line.includes(' pv ');
			if (wanted) this.emit({ type: 'info', fen: this.#current, line });
		}
	}
}

/** Analyses running now, to post positions to and to cap how many engines run at once. */
export const sessions = new Map<string, Session>();
export const MAX_SESSIONS = 4;
