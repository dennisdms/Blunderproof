<script lang="ts">
	import type { Color } from 'chessops/types';
	import Clock from './Clock.svelte';

	/** A player's bar over or under the board: who they are, and their clock where there is one. */
	interface Props {
		color: Color;
		name: string;
		elo: number | null;
		/** Seconds left; none when the game has no clocks. */
		clock?: { seconds: number | undefined; running: boolean };
	}
	let { color, name, elo, clock }: Props = $props();
</script>

<div class="player">
	<span class="swatch {color}" title={color === 'white' ? 'White' : 'Black'}></span>
	<b>{name}</b>
	{#if elo}<span class="elo">{elo}</span>{/if}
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
		margin-left: auto;
	}
	@media (max-width: 760px) {
		.player {
			height: 2.5rem;
			padding: 0 var(--space-3);
		}
	}
</style>
