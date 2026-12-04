import type { Color } from 'chessops/types';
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

export class Analysis {
	status = $state<'starting' | 'ready' | 'error'>('starting');
	error = $state<string>();
	/** The name the engine gives itself. */
	name = $state<string>();
	/** The engine's best lines in the position last asked about, best first. */
	lines = $state<EngineLine[]>([]);
	/** For human-like engines: the moves people are likely to play there, most likely first. */
	likely = $state<{ uci: string; percent: number }[]>([]);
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
			const { session, name } = JSON.parse((e as MessageEvent<string>).data) as {
				session: string;
				name: string;
			};
			this.#session = session;
			this.name = name;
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
			if (parsed) this.lines[parsed.rank - 1] = parsed;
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
