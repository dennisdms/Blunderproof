<script lang="ts">
	import { accuracyPoints } from '#lib/accuracy.js';

	/**
	 * A player's accuracy over time, oldest first. Pointing at it says which game or games; a click
	 * opens a game.
	 */
	interface Props {
		games: Parameters<typeof accuracyPoints>[0];
		href: (id: string) => string;
	}
	let { games, href }: Props = $props();
	const points = $derived(accuracyPoints(games));

	const lowest = $derived(Math.min(50, ...points.map((p) => p.accuracy)));
	/** The scale starts at a round number under the worst game. */
	const floor = $derived(Math.max(0, Math.floor((lowest - 5) / 25) * 25));
	const lines = $derived([100, 75, 50, 25, 0].filter((n) => n >= floor));
	const x = (i: number) => (100 * i) / (points.length - 1);
	const y = (accuracy: number) => (100 * (100 - accuracy)) / (100 - floor);
	const line = $derived(points.map((p, i) => `${x(i)},${y(p.accuracy)}`).join(' '));

	let plot: HTMLElement | undefined = $state();
	let hovered = $state<number>();
	/** Moving a mouse points at a game; so does touching one, which the click that follows opens. */
	function pointAt(e: PointerEvent) {
		const { left, width } = plot!.getBoundingClientRect();
		const at = Math.round(((e.clientX - left) / width) * (points.length - 1));
		hovered = Math.max(0, Math.min(points.length - 1, at));
	}
	const shown = $derived(hovered ?? points.length - 1);
	const point = $derived(points[shown]);
	const day = (at: Date) =>
		at.toLocaleDateString(undefined, {
			day: 'numeric',
			month: 'short',
			year: at.getFullYear() === new Date().getFullYear() ? undefined : 'numeric'
		});
	/** When a point's games were played, e.g. "Dec 3 – Dec 9". */
	const when = (p: typeof point) =>
		[...new Set([p.from, p.to].flatMap((at) => (at ? [day(at)] : [])))].join(' – ');
</script>

<div class="chart">
	{#each lines as n (n)}<span class="label" style:top="{y(n)}%">{n}%</span>{/each}
	<!-- The games and their accuracy are in the list below; this is the picture of it. -->
	<!-- eslint-disable svelte/no-navigation-without-resolve -- resolved by the page -->
	<a
		class="plot"
		href={point.id && href(point.id)}
		bind:this={plot}
		onpointerdown={pointAt}
		onpointermove={pointAt}
		onpointerleave={(e) => {
			// Lifting a finger leaves too, before the click.
			if (e.pointerType !== 'touch') hovered = undefined;
		}}
		onpointercancel={() => (hovered = undefined)}
		tabindex="-1"
		aria-label="Accuracy over {games.length} analysed games, from {Math.round(
			points[0].accuracy
		)}% to {Math.round(points[points.length - 1].accuracy)}%"
	>
		<svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
			{#each lines as n (n)}<line x1="0" x2="100" y1={y(n)} y2={y(n)} />{/each}
			<polyline points={line} />
		</svg>
		<span class="dot" style:left="{x(shown)}%" style:top="{y(point.accuracy)}%"></span>
		{#if hovered !== undefined}
			<span class="tip" class:right={x(shown) > 50} style:left="{x(shown)}%">
				<b>{point.accuracy.toFixed(1)}%</b>
				{point.label}{#if when(point)}, {when(point)}{/if}
			</span>
		{/if}
	</a>
	<!-- eslint-enable svelte/no-navigation-without-resolve -->
</div>

<style>
	.chart {
		position: relative;
		flex: 1;
		min-height: 5.5rem;
		margin: var(--space-2) 0.375rem 0.375rem 2.5rem;
	}
	.label {
		position: absolute;
		right: calc(100% + 0.5rem);
		transform: translateY(-50%);
		font-size: var(--text-xs);
		color: var(--fg-muted);
	}
	.plot {
		position: absolute;
		inset: 0;
	}
	svg {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
		overflow: visible;
	}
	line,
	polyline {
		fill: none;
		vector-effect: non-scaling-stroke;
	}
	line {
		stroke: var(--border);
	}
	polyline {
		stroke: var(--accent);
		stroke-width: 2;
		stroke-linejoin: round;
		stroke-linecap: round;
	}
	.dot {
		position: absolute;
		width: 8px;
		height: 8px;
		margin: -4px 0 0 -4px;
		border-radius: 50%;
		background: var(--accent);
		box-shadow: 0 0 0 2px var(--bg-panel);
	}
	.tip {
		position: absolute;
		bottom: calc(100% + 0.25rem);
		padding: 2px var(--space-2);
		border: 1px solid var(--border-strong);
		border-radius: var(--radius);
		background: var(--bg-raised);
		color: var(--fg);
		font-size: var(--text-xs);
		white-space: nowrap;
	}
	/* Past the middle it hangs left of the point, so it stays inside the card. */
	.tip.right {
		transform: translateX(-100%);
	}
</style>
