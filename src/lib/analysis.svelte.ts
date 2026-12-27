import type { Color } from 'chessops/types';
import type { Chess } from 'chessops/chess';
import { makeFen } from 'chessops/fen';
import { evaluate } from './evaluate';
import type { PositionEval } from './review';
import type { EngineRef } from './study';
import { parseInfo, parseMoveStat, type EngineLine } from './uci';

/*
 * An engine on the server analysing the position on the board. Its output streams in as
 * server-sent events; each new position is posted to the session the stream announces.
 */

interface Position {
	fen: string;
	turn: Color;
}

/** How deep a search goes before its eval is good enough to judge a move by. */
const JUDGING_DEPTH = 10;

export class Analysis {
	status = $state<'starting' | 'ready' | 'error'>('starting');
	error = $state<string>();
	/** The engine's best lines in the position last asked about, best first. */
	lines = $state<EngineLine[]>([]);
	/** For human-like engines: the moves people are likely to play there, most likely first. */
	likely = $state<{ uci: string; percent: number }[]>([]);
	/** What the engine made of each position it has looked at long enough, by FEN, to judge moves. */
	evals = $state<Record<string, PositionEval>>({});
	depth = $derived(Math.max(0, ...this.lines.filter(Boolean).map((l) => l.depth)));

	#source: EventSource;
	#session: string | undefined;
	#position: Position | undefined;

	constructor(
		private engine: EngineRef,
		rating?: number
	) {
		const query = `engine=${encodeURIComponent(engine.id)}${rating ? `&rating=${rating}` : ''}`;
		this.#source = new EventSource(`/analysis?${query}`);
		this.#source.addEventListener('ready', (e) => {
			const { session } = JSON.parse((e as MessageEvent<string>).data) as { session: string };
			this.#session = session;
			this.status = 'ready';
			this.#post();
		});
		this.#source.addEventListener('info', (e) => {
			const { fen, line } = JSON.parse((e as MessageEvent<string>).data) as {
				fen: string;
				line: string;
			};
			// Lines for a position the board has moved on from are dropped.
			if (!this.#position || fen !== this.#position.fen) return;
			if (this.engine.kind === 'human') {
				const stat = parseMoveStat(line);
				if (stat) {
					this.likely = [...this.likely.filter((m) => m.uci !== stat.uci), stat].sort(
						(a, b) => b.percent - a.percent
					);
				}
				return;
			}
			const parsed = parseInfo(line, this.#position.turn);
			if (!parsed) return;
			this.lines[parsed.rank - 1] = parsed;
			if (parsed.rank === 1 && parsed.depth >= JUDGING_DEPTH) this.evals[fen] = parsed;
		});
		// A search can end short of the judging depth, if the server is set to; that's its verdict.
		this.#source.addEventListener('done', (e) => {
			const { fen } = JSON.parse((e as MessageEvent<string>).data) as { fen: string };
			if (fen === this.#position?.fen && this.lines[0]) this.evals[fen] ??= this.lines[0];
		});
		this.#source.addEventListener('failed', (e) => {
			const { error } = JSON.parse((e as MessageEvent<string>).data) as { error: string };
			this.#fail(error);
		});
		this.#source.onerror = () => {
			if (this.status !== 'error') this.#fail('Lost the connection to the engine on the server.');
		};
	}

	/** Analyses `fen` from now on, stopping whatever was running. */
	analyse(fen: string, turn: Color) {
		if (this.#position?.fen === fen) return;
		this.#position = { fen, turn };
		this.lines = [];
		this.likely = [];
		this.#post();
	}

	/** Finds the eval of a position the board didn't stay on long enough, beside the live analysis. */
	async lookUp(pos: Chess) {
		try {
			const found = await evaluate(this.engine.id, pos);
			this.evals[makeFen(pos.toSetup())] ??= found;
		} catch {
			// The move just goes unmarked.
		}
	}

	dispose() {
		this.#source.close();
	}

	#post() {
		if (!this.#session || !this.#position) return;
		fetch(`/analysis/${this.#session}`, {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify({ fen: this.#position.fen })
		})
			.then((res) => {
				if (!res.ok) this.#fail('The engine on the server stopped.');
			})
			.catch(() => this.#fail('Lost the connection to the engine on the server.'));
	}

	#fail(message: string) {
		this.status = 'error';
		this.error = message;
		this.dispose();
	}
}
