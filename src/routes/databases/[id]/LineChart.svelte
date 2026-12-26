<script lang="ts">
	/**
	 * A line over time, oldest first. Pointing at it says what a point is; a click opens its page,
	 * when it has one.
	 */
	interface Point {
		/** Where it is across the chart, from 0 to 1. */
		x: number;
		value: number;
		/** What's said when it's pointed at: its value, and what it's about. */
		title: string;
		detail: string;
		href?: string;
	}
	interface Props {
		points: Point[];
		/** The values lines are drawn at; the lowest and highest are the chart's edges. */
		scale: number[];
		format?: (value: number) => string;
		/** What it shows, for screen readers. */
		label: string;
	}
	let { points, scale, format = String, label }: Props = $props();

	const floor = $derived(Math.min(...scale));
	const top = $derived(Math.max(...scale));
	const x = (p: Point) => 100 * p.x;
	const y = (value: number) => (100 * (top - value)) / (top - floor);
	const line = $derived(points.map((p) => `${x(p)},${y(p.value)}`).join(' '));

	let plot: HTMLElement | undefined = $state();
	let hovered = $state<number>();
	/** Moving a mouse points at the nearest; so does touching one, which the click that follows opens. */
	function pointAt(e: PointerEvent) {
		const { left, width } = plot!.getBoundingClientRect();
		const at = (e.clientX - left) / width;
		const away = points.map((p) => Math.abs(p.x - at));
		hovered = away.indexOf(Math.min(...away));
	}
	const point = $derived(points[hovered ?? points.length - 1] ?? points[points.length - 1]);
</script>

<div class="chart">
	{#each scale as n (n)}<span class="label" style:top="{y(n)}%">{format(n)}</span>{/each}
	<!-- eslint-disable svelte/no-navigation-without-resolve -- resolved by who gives the points -->
	<a
		class="plot"
		href={point.href}
		bind:this={plot}
		onpointerdown={pointAt}
		onpointermove={pointAt}
		onpointerleave={(e) => {
			// Lifting a finger leaves too, before the click.
			if (e.pointerType !== 'touch') hovered = undefined;
		}}
		onpointercancel={() => (hovered = undefined)}
		tabindex="-1"
		role={point.href ? undefined : 'img'}
		aria-label={label}
	>
		<svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
			{#each scale as n (n)}<line x1="0" x2="100" y1={y(n)} y2={y(n)} />{/each}
			<polyline points={line} />
		</svg>
		<span class="dot" style:left="{x(point)}%" style:top="{y(point.value)}%"></span>
		{#if hovered !== undefined}
			<span class="tip" class:right={point.x > 0.5} style:left="{x(point)}%">
				<b>{point.title}</b>
				{point.detail}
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
