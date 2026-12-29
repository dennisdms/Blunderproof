<script lang="ts">
	import type { PageData } from './$types';

	/** Simple numbers about the games the stats cover. */
	type Stats = NonNullable<PageData['stats']>;
	let { numbers: n, range }: Pick<Stats, 'numbers' | 'range'> = $props();

	const MINUTE = 60_000;
	const time = (ms: number) =>
		ms < 90 * MINUTE ? `${Math.round(ms / MINUTE)} min` : `${Math.round(ms / MINUTE / 60)} h`;
	const moves = (count: number) => `${count} ${count === 1 ? 'move' : 'moves'}`;
	/** Those the games don't say are left out. */
	const shown = $derived(
		n
			? [
					{ label: 'average moves per game', value: Math.round(n.averageMoves) },
					{ label: 'average game time', value: n.averageTime && time(n.averageTime) },
					{ label: 'spent playing', value: n.totalTime && time(n.totalTime) },
					{ label: 'wins in a row at best', value: n.streak },
					{ label: 'checkmates given', value: n.checkmates },
					{ label: 'fastest checkmate', value: n.fastestCheckmate && moves(n.fastestCheckmate) },
					{ label: 'longest game', value: moves(n.longest) },
					{ label: 'highest rating beaten', value: n.highestBeaten }
				].filter((s) => s.value !== undefined)
			: []
	);
</script>

<section class="card" aria-labelledby="numbers">
	<header><h2 id="numbers">Your games</h2></header>
	{#if n}
		<dl>
			{#each shown as s (s.label)}
				<div>
					<dt>{s.label}</dt>
					<dd>{s.value}</dd>
				</div>
			{/each}
		</dl>
	{:else if range !== 'latest' && range !== 'all'}
		<p class="muted">No finished games in this time.</p>
	{:else}
		<p class="muted">Finished games show here in numbers.</p>
	{/if}
</section>

<style>
	dl {
		display: grid;
		grid-template-columns: repeat(4, minmax(0, 1fr));
		gap: var(--space-6) var(--space-4);
		margin: 0;
	}
	/* The number over what it's of. */
	dl div {
		display: flex;
		flex-direction: column-reverse;
		justify-content: flex-end;
	}
	dt {
		font-size: var(--text-s);
		color: var(--fg-muted);
	}
	dd {
		margin: 0;
		font-size: 2rem;
		font-weight: 700;
		line-height: 1.15;
		letter-spacing: -0.03em;
	}
	@media (max-width: 760px) {
		dl {
			grid-template-columns: repeat(2, minmax(0, 1fr));
		}
		dd {
			font-size: 1.625rem;
		}
	}
</style>
