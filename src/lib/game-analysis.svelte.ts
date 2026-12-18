import type { PositionEval } from './review';

/*
 * A game's analyses on the server, as the browser sees them: refreshed every second while
 * one is waiting or running, so progress and evals fill in as the engine finds them.
 */

export interface GameAnalysis {
	engineId: string;
	engineName: string;
	depth: number;
	status: 'queued' | 'running' | 'done' | 'failed';
	error: string | null;
	evals: PositionEval[];
}

const POLL_MS = 1000;

export class GameAnalyses {
	list = $state<GameAnalysis[]>([]);
	error = $state<string>();
	busy = $derived(this.list.some((a) => a.status === 'queued' || a.status === 'running'));
	#gameId: string;

	/** `source` gives the game and its analyses as the page loaded them; a new game starts over. */
	constructor(source: () => { gameId: string; analyses: GameAnalysis[] }) {
		({ gameId: this.#gameId, analyses: this.list } = source());
		$effect.pre(() => {
			({ gameId: this.#gameId, analyses: this.list } = source());
			this.error = undefined;
		});
		$effect(() => {
			if (!this.busy) return;
			const timer = setInterval(() => void this.refresh(), POLL_MS);
			return () => clearInterval(timer);
		});
	}

	find = (engineId: string | undefined) => this.list.find((a) => a.engineId === engineId);

	async refresh() {
		const res = await fetch(`/games/${this.#gameId}/analysis`);
		if (res.ok) this.list = (await res.json()) as GameAnalysis[];
	}

	async start(engineId: string) {
		this.error = undefined;
		const res = await fetch(`/games/${this.#gameId}/analysis`, {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify({ engine: engineId })
		});
		if (!res.ok) {
			this.error = ((await res.json().catch(() => ({}))) as { message?: string }).message;
		}
		await this.refresh();
	}

	async cancel(engineId: string) {
		await fetch(`/games/${this.#gameId}/analysis/${encodeURIComponent(engineId)}`, {
			method: 'DELETE'
		});
		await this.refresh();
	}
}
