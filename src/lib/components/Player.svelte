<script lang="ts">
	import type { Color } from 'chessops/types';
	import type { Snippet } from 'svelte';
	import Clock from './Clock.svelte';

	/** A player's bar over or under the board: who they are, and their clock where there is one. */
	interface Props {
		color: Color;
		name: string;
		elo: number | null;
		/** Seconds left; none when the game has no clocks. */
		clock?: { seconds: number | undefined; running: boolean };
		/** Before the name, e.g. a phone's way back out of the page. */
		lead?: Snippet;
		/** Small controls for the board, left of the clock: icons as `.icon`. */
		tools?: Snippet;
	}
	let { color, name, elo, clock, lead, tools }: Props = $props();
</script>

<div class="player">
	{@render lead?.()}
	<span class="swatch {color}" title={color === 'white' ? 'White' : 'Black'}></span>
	<b>{name}</b>
	{#if elo}<span class="elo">{elo}</span>{/if}
	{#if tools}<div class="tools">{@render tools()}</div>{/if}
	{#if clock}<Clock side={color} seconds={clock.seconds} running={clock.running} />{/if}
</div>

<style>
	.player {
		display: flex;
		align-items: center;
		gap: var(--space-2);
		height: 2.75rem;
		min-width: 0;
	}
	b {
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		font-weight: 600;
	}
	.elo {
		font-size: var(--text-s);
		color: var(--fg-muted);
	}
	.swatch {
		flex: none;
		width: 0.75rem;
		height: 0.75rem;
		border-radius: 3px;
		box-shadow: 0 0 0 1px var(--fg-faint);
	}
	.swatch.white {
		background: var(--eval-white);
	}
	.swatch.black {
		background: var(--eval-black);
	}
	.player > :global(.clock) {
		flex: none;
		margin-left: auto;
	}
	.tools {
		flex: none;
		display: flex;
		align-items: center;
		margin-left: auto;
	}
	.tools + :global(.clock) {
		margin-left: 0;
	}
	.tools :global(.icon) {
		display: grid;
		place-items: center;
		width: var(--tap);
		height: var(--tap);
		padding: 0;
		border: none;
		background: none;
		color: var(--fg-muted);
	}
	.tools :global(.icon:hover) {
		background: var(--bg-hover);
		color: var(--fg);
	}
	.tools :global(.icon svg) {
		width: 1.125rem;
		height: 1.125rem;
		fill: none;
		stroke: currentColor;
		stroke-width: 1.8;
		stroke-linecap: round;
		stroke-linejoin: round;
	}
	@media (max-width: 760px) {
		.player {
			padding: 0 var(--space-4);
		}
	}
	/* The back button, and a little space over and under it. */
	@media (max-width: 760px) {
		.player:has(> :global(.back)) {
			height: calc(var(--tap) + 2 * var(--space-1));
		}
	}
</style>
