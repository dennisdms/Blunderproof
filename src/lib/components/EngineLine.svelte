<script lang="ts">
	import { formatScore, type EngineLine } from '#lib/uci.js';
	import San from './San.svelte';

	/* One of the engine's lines in a row: its score, then as many whole moves as fit. */

	interface Props {
		line: EngineLine & { sans: string[] };
		/** Moves played to reach the position, to number the line. */
		ply: number;
		/** Without it where the eval bar says it already. */
		score?: boolean;
		/** Called with the move under the pointer: how many moves into the line, and its element. */
		onhover?: (count: number, el: HTMLElement) => void;
		/** Called when the pointer leaves a move. */
		onleave?: () => void;
	}

	let { line, ply, score = true, onhover, onleave }: Props = $props();

	const black = $derived('mate' in line.score ? line.score.mate < 0 : line.score.cp < 0);
</script>

{#if score}<span class="score" class:black>{formatScore(line.score)}</span>{/if}
<span class="pv">
	{#each line.sans as san, i (i)}
		{@const p = ply + i}
		<!-- Kept whole: a move that doesn't fit is left out with its number. -->
		<span class="step">
			{#if p % 2 === 0}<span class="num">{p / 2 + 1}.</span>
			{:else if i === 0}<span class="num">{(p + 1) / 2}…</span>{/if}
			<span
				class="ply"
				class:lit={onhover}
				role="presentation"
				onpointerenter={(e) => onhover?.(i + 1, e.currentTarget)}
				onpointerleave={onleave}
			>
				<San {san} />
			</span>
		</span>
	{/each}
</span>

<style>
	.score {
		flex: none;
		width: 3.25rem;
		padding: 0 0.25rem;
		border-radius: 6px;
		text-align: center;
		font-weight: 700;
		font-size: var(--text-xs);
		line-height: 1.375rem;
		background: var(--eval-white);
		color: var(--eval-black);
	}
	.score.black {
		background: var(--eval-black);
		color: var(--eval-white);
		box-shadow: inset 0 0 0 1px var(--border-strong);
	}
	.pv {
		flex: 1;
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		line-height: var(--row);
		font-family: var(--sans);
		font-size: var(--text-m);
		font-weight: 500;
	}
	/* Proportional, unlike moves elsewhere, to fit more of each line. */
	.pv :global(.san) {
		font-family: inherit;
	}
	.step {
		display: inline-block;
		margin-right: 0.3em;
	}
	.ply.lit:hover {
		color: var(--accent);
	}
	.num {
		color: var(--fg-faint);
		margin-left: 0.15em;
	}
</style>
