import type { Color } from 'chessops/types';
import { parseInfo, type EngineLine } from './uci';

/*
 * A UCI engine running in a Web Worker, analysing one position at a time. Engines like the
 * stockfish.js builds take commands and send output as strings over postMessage.
 */

export const LINES = 3;
export const MAX_DEPTH = 22;
const START_TIMEOUT_MS = 15_000;

interface Search {
	fen: string;
	turn: Color;
}

export class Analysis {
	status = $state<'starting' | 'ready' | 'error'>('starting');
	error = $state<string>();
	/** The name the engine gives itself. */
	name = $state<string>();
	/** The engine's best lines in the position last asked about, best first. */
	lines = $state<EngineLine[]>([]);
	depth = $derived(Math.max(0, ...this.lines.map((l) => l.depth)));

	#worker: Worker | undefined;
	#current: Search | undefined;
	#next: Search | undefined;
	#searching = false;
	#timer: ReturnType<typeof setTimeout> | undefined;

	constructor(url: string) {
		try {
			this.#worker = new Worker(url);
		} catch (e) {
			this.#fail(`The engine couldn’t start: ${String(e)}`);
			return;
		}
		this.#worker.onmessage = (e: MessageEvent) => {
			if (typeof e.data === 'string') for (const line of e.data.split('\n')) this.#read(line);
		};
		this.#worker.onerror = (e) => {
			e.preventDefault();
			this.#fail(`The engine stopped with an error${e.message ? `: ${e.message}` : '.'}`);
		};
		this.#timer = setTimeout(
			() => this.#fail('The engine didn’t answer. Is it a UCI engine built to run in a browser?'),
			START_TIMEOUT_MS
		);
		this.#send('uci');
	}

	/** Analyses `fen` from now on, stopping whatever was running. */
	analyse(fen: string, turn: Color) {
		if (this.#current?.fen === fen && !this.#next) return;
		this.#next = { fen, turn };
		this.lines = [];
		if (this.status !== 'ready') return;
		if (this.#searching) this.#send('stop');
		else this.#go();
	}

	dispose() {
		clearTimeout(this.#timer);
		this.#send('quit');
		this.#worker?.terminate();
		this.#worker = undefined;
	}

	#send(command: string) {
		this.#worker?.postMessage(command);
	}

	#fail(message: string) {
		this.status = 'error';
		this.error = message;
		this.dispose();
	}

	#go() {
		const search = this.#next;
		if (!search) return;
		this.#next = undefined;
		this.#current = search;
		this.lines = [];
		this.#searching = true;
		this.#send(`position fen ${search.fen}`);
		this.#send(`go depth ${MAX_DEPTH}`);
	}

	#read(text: string) {
		const t = text.trim();
		if (t.startsWith('id name ')) this.name = t.slice('id name '.length);
		else if (t === 'uciok') {
			this.#send(`setoption name MultiPV value ${LINES}`);
			this.#send('isready');
		} else if (t === 'readyok' && this.status === 'starting') {
			clearTimeout(this.#timer);
			this.status = 'ready';
			this.#go();
		} else if (t.startsWith('bestmove')) {
			this.#searching = false;
			this.#go();
		} else if (this.#current && !this.#next) {
			// Output from a search being stopped is for the old position, so it waits for bestmove.
			const line = parseInfo(t, this.#current.turn);
			if (line && line.rank <= LINES) this.lines[line.rank - 1] = line;
		}
	}
}

/** Starts the engine at `url` to learn its name, or why it doesn't work. */
export function probe(url: string): Promise<{ name: string } | { error: string }> {
	return new Promise((resolve) => {
		const analysis = new Analysis(url);
		const check = setInterval(() => {
			if (analysis.status === 'starting') return;
			clearInterval(check);
			if (analysis.status === 'ready') resolve({ name: analysis.name ?? 'Unnamed engine' });
			else resolve({ error: analysis.error ?? 'The engine didn’t start.' });
			analysis.dispose();
		}, 100);
	});
}
