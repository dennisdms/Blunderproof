<script lang="ts">
	import type { Color } from 'chessops/types';

	interface Game {
		white: string;
		black: string;
		whiteElo: number | null;
		blackElo: number | null;
		side: Color;
	}

	/** A game's players in a list, White over Black, you in bold. `Score` goes beside them. */
	let { game: g }: { game: Game } = $props();
</script>

<span class="players">
	{#each ['white', 'black'] as const as side (side)}
		{@const elo = side === 'white' ? g.whiteElo : g.blackElo}
		<span class="player">
			<span class="swatch {side}" title={side === 'white' ? 'White' : 'Black'}></span>
			<span class="name" class:you={side === g.side}>{g[side]}</span>
			{#if elo}<span class="elo">{elo}</span>{/if}
		</span>
	{/each}
</span>

<style>
	.players {
		display: grid;
		gap: 2px;
		color: var(--fg);
	}
	.player {
		display: flex;
		align-items: center;
		gap: var(--space-2);
		min-width: 0;
		white-space: nowrap;
	}
	.name {
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.name.you {
		font-weight: 600;
	}
	.elo {
		font-size: var(--text-s);
		color: var(--fg-muted);
	}
	.swatch {
		flex: none;
		width: 0.75em;
		height: 0.75em;
		border-radius: 2px;
		box-shadow: 0 0 0 1px var(--fg-faint);
	}
	.swatch.white {
		background: var(--eval-white);
	}
	.swatch.black {
		background: var(--eval-black);
	}
</style>
