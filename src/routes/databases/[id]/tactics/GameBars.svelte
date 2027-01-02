<script lang="ts">
	/**
	 * A bar for each game, oldest first, with its parts on top of each other. The bars get finer the
	 * more games there are; once they'd be too fine to see, each is the average of a few games.
	 */
	interface Props {
		games: { good?: number; even?: number; bad?: number }[];
		/** What it shows, for screen readers. */
		label: string;
	}
	let { games, label }: Props = $props();

	/** The finest a bar gets, in pixels. */
	const FINEST = 2;
	const PARTS = ['good', 'even', 'bad'] as const;

	let width = $state(0);
	const each = $derived(Math.max(1, Math.ceil((games.length * FINEST) / (width || 300))));
	const bars = $derived(
		Array.from({ length: Math.ceil(games.length / each) }, (_, i) => {
			const group = games.slice(i * each, (i + 1) * each);
			const mean = (part: (typeof PARTS)[number]) =>
				group.reduce((sum, g) => sum + (g[part] ?? 0), 0) / group.length;
			return { good: mean('good'), even: mean('even'), bad: mean('bad') };
		})
	);
	const top = $derived(
		Math.max(1, Math.ceil(Math.max(...bars.map((b) => b.good + b.even + b.bad))))
	);
	const step = $derived(width / bars.length);
	const gap = $derived(step >= 3 ? Math.min(3, step / 4) : 0);
</script>

<div class="chart" role="img" aria-label={label}>
	{#each [top, 0] as n (n)}
		<span class="label" style:top="{100 - (100 * n) / top}%">{n}</span>
		<i class="line" style:top="{100 - (100 * n) / top}%"></i>
	{/each}
	<div class="bars" bind:clientWidth={width} style:gap="{gap}px">
		{#each bars as b, i (i)}
			<span class="bar">
				{#each PARTS as part (part)}
					{#if b[part]}<span class={part} style:height="{(100 * b[part]) / top}%"></span>{/if}
				{/each}
			</span>
		{/each}
	</div>
</div>

<style>
	.chart {
		position: relative;
		flex: 1 0 auto;
		min-width: 0;
		min-height: 9rem;
		margin: var(--space-2) 0 0.375rem 1.5rem;
	}
	.label {
		position: absolute;
		right: calc(100% + 0.5rem);
		transform: translateY(-50%);
		font-size: var(--text-xs);
		color: var(--fg-muted);
	}
	.line {
		position: absolute;
		inset-inline: 0;
		height: 1px;
		background: var(--border);
	}
	.bars {
		position: absolute;
		inset: 0;
		display: flex;
	}
	.bar {
		flex: 1 1 0;
		display: flex;
		flex-direction: column-reverse;
		min-width: 0;
	}
	.bar > :last-child {
		border-radius: 1px 1px 0 0;
	}
	.good {
		background: var(--accent);
	}
	.even {
		background: var(--fg-faint);
	}
	.bad {
		background: var(--lost);
	}
</style>
