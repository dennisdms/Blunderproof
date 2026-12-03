import { spawn } from 'node:child_process';
import { accessSync, constants, readdirSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { createInterface } from 'node:readline';

/*
 * Chess engines on the server: UCI programs in a folder, each analysis running its own process.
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

/** Every executable in `dir`, or symlink to one, by name. */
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

/** An engine process, read line by line. */
class UciProcess {
	#child;
	#closed = false;

	constructor(path: string, online: (line: string) => void, onexit: (error?: string) => void) {
		this.#child = spawn(path, [], { stdio: ['pipe', 'pipe', 'ignore'] });
		createInterface({ input: this.#child.stdout }).on('line', online);
		// Writing to an engine that just quit fails; its exit is reported below.
		this.#child.stdin.on('error', () => {});
		this.#child.on('error', (e) => {
			this.#closed = true;
			onexit(e.message);
		});
		this.#child.on('exit', (code) => {
			const killed = this.#closed;
			this.#closed = true;
			onexit(killed || code === 0 ? undefined : `It stopped with exit code ${code}.`);
		});
	}

	send(command: string) {
		if (!this.#closed) this.#child.stdin.write(`${command}\n`);
	}

	kill() {
		if (this.#closed) return;
		this.send('quit');
		this.#closed = true;
		this.#child.kill();
	}
}

const probes = new Map<string, Promise<{ name: string } | { error: string }>>();

/** The name the engine gives itself, or why it doesn't start; remembered until the file changes. */
export function probeEngine(engine: Engine): Promise<{ name: string } | { error: string }> {
	let key: string;
	try {
		key = `${engine.path}:${statSync(engine.path).mtimeMs}`;
	} catch {
		return Promise.resolve({ error: 'The engine’s file is gone.' });
	}
	const known = probes.get(key);
	if (known) return known;
	const probe = new Promise<{ name: string } | { error: string }>((done) => {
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
			(error) => done({ error: `It didn’t start: ${error ?? 'it quit before answering.'}` })
		);
		const timer = setTimeout(() => {
			done({ error: 'It didn’t answer. Is it a UCI engine?' });
			proc.kill();
		}, PROBE_TIMEOUT_MS);
		proc.send('uci');
	});
	probes.set(key, probe);
	return probe;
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
