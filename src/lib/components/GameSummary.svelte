<script lang="ts">
	import type { Color } from 'chessops/types';
	import type { Snippet } from 'svelte';
	import { RESULTS } from '#lib/game-filter.js';
	import { formatTimeControl } from '#lib/games.js';
	import type { GameResult } from '#lib/targets.js';
	import MiniBoard from './MiniBoard.svelte';

	interface Game {
		fen: string;
		lastMove?: string;
		side: Color;
		white: string;
		black: string;
		whiteElo: number | null;
		blackElo: number | null;
		result: GameResult | undefined;
		timeControl: string | null;
		databaseName: string | null;
	}

	/**
	 * One of your games in a list, as two cells of its row: how it ended up on the board, and whom
	 * it was against. `children` go under that.
	 */
	let { game: g, children }: { game: Game; children?: Snippet } = $props();

	const opponent = $derived(g.side === 'white' ? g.black : g.white);
	const elo = $derived(g.side === 'white' ? g.blackElo : g.whiteElo);
	/** What's known of the game after its result, e.g. "10+5 as White, dmsdennis". */
	const about = $derived(
		[
			`${g.timeControl ? `${formatTimeControl(g.timeControl)} as` : 'As'} ${g.side === 'white' ? 'White' : 'Black'}`,
			g.databaseName
		]
			.filter(Boolean)
			.join(', ')
	);
</script>

<span class="board"><MiniBoard fen={g.fen} lastMove={g.lastMove} orientation={g.side} /></span>
<div class="what">
	<span class="title">
		Game against {opponent}
		{#if elo}<span class="elo">{elo}</span>{/if}
	</span>
	<span class="meta">
		{#if g.result}<span class="result {g.result}">{RESULTS[g.result]}</span>,{/if}
		{about}
	</span>
	{@render children?.()}
</div>

<style>
	.what {
		display: grid;
		gap: 2px;
		min-width: 0;
	}
	.title,
	.meta {
		overflow: hidden;
		white-space: nowrap;
		text-overflow: ellipsis;
	}
	.title {
		font-weight: 600;
		color: var(--fg);
	}
	.elo {
		margin-left: var(--space-1);
		font-size: var(--text-s);
		font-weight: 400;
		color: var(--fg-muted);
	}
	.meta {
		font-size: var(--text-s);
		color: var(--fg-muted);
	}
	.result {
		font-weight: 600;
	}
	.result.won {
		color: var(--green);
	}
	.result.lost {
		color: var(--danger);
	}
	@media (max-width: 640px) {
		.what {
			grid-column: 2 / -1;
		}
	}
</style>
