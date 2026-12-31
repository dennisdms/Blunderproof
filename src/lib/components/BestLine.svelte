<script lang="ts">
	import { CARD_LINES } from '#lib/study.js';
	import type { EngineLine as Line } from '#lib/uci.js';
	import EngineLine from './EngineLine.svelte';
	import San from './San.svelte';

	/* The engine's best line in one row under a phone's eval bar; a tap shows the next best too. */

	interface Props {
		/** The best lines with their moves as SAN, best first; empty until they come in. */
		lines: (Line & { sans: string[] })[];
		/** From a human-like engine, in place of lines: the moves people are likely to play. */
		likely?: { san: string; percent: number }[];
		/** Moves played to reach the position, to number the lines. */
		ply: number;
		/** What went wrong, said in place of the lines. */
		error?: string;
	}

	let { lines, likely, ply, error }: Props = $props();

	/** Showing the next best lines too. */
	let open = $state(false);
</script>

{#if error}
	<!-- The Analysis tab has it as an alert. -->
	<p class="best error">{error}</p>
{:else if likely}
	<p class="best likely" role="group" aria-label="Likely moves here">
		{#each likely as m (m.san)}
			<span><San san={m.san} /> <span class="percent">{Math.round(m.percent)}%</span></span>
		{:else}
			<span class="percent">Thinking…</span>
		{/each}
	</p>
{:else}
	<button
		class="best"
		aria-expanded={open}
		aria-label="Best lines"
		aria-describedby="best-lines"
		disabled={lines.length === 0}
		onclick={() => (open = !open)}
	>
		<!-- Its height is set by being open, not by the lines in so far, so moves don't shift the page. -->
		<span class="lines" id="best-lines" style:--rows={open ? CARD_LINES : 1}>
			{#each open ? lines : lines.slice(0, 1) as line (line.rank)}
				<!-- Alone, its score is on the eval bar right above. -->
				<span class="line"><EngineLine {line} {ply} score={open} /></span>
			{:else}
				<span class="line percent">Thinking…</span>
			{/each}
		</span>
		<svg class:open viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg>
	</button>
{/if}

<style>
	.best {
		--row: 2rem;
		display: flex;
		gap: var(--space-2);
		width: 100%;
		min-height: var(--row);
		margin: 0;
		padding: 0 var(--space-2);
		border: none;
		border-radius: 0;
		background: none;
		color: var(--fg);
		font-size: var(--text-m);
		text-align: left;
	}
	.best:hover:not(:disabled) {
		background: none;
	}
	.best:disabled {
		opacity: 1;
	}
	.best.error {
		align-items: center;
		color: var(--danger);
		font-size: var(--text-s);
	}
	/* One row: what doesn't fit wraps out of sight. */
	.likely {
		flex-wrap: wrap;
		gap: 0 var(--space-4);
		height: var(--row);
		overflow: hidden;
		line-height: var(--row);
		font-weight: 500;
	}
	.likely :global(.san) {
		font-family: var(--sans);
	}
	.percent {
		color: var(--fg-muted);
	}
	.lines {
		flex: 1;
		min-width: 0;
		height: calc(var(--rows) * var(--row));
	}
	.line {
		display: flex;
		align-items: center;
		gap: var(--space-2);
		min-width: 0;
		height: var(--row);
	}
	svg {
		flex: none;
		width: 1rem;
		height: var(--row);
		fill: none;
		stroke: var(--fg-muted);
		stroke-width: 2;
		stroke-linecap: round;
		stroke-linejoin: round;
	}
	svg.open {
		transform: rotate(180deg);
	}
</style>
