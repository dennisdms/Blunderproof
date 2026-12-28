<script lang="ts">
	import type { PageData } from './$types';
	import AccuracyChart from './AccuracyChart.svelte';
	import Openings from './Openings.svelte';

	/** The Stats side of a database's page: what its player opens with, and how accurate they are. */
	interface Props {
		databaseId: string;
		player: string;
		stats: NonNullable<PageData['stats']>;
		/** The speed the page keeps to, if one is picked. */
		time: PageData['time'];
		href: (game: string) => string;
	}
	let { databaseId, player, stats, time, href }: Props = $props();

	const { range, accuracy, openings } = $derived(stats);
	const average = $derived(accuracy.reduce((sum, g) => sum + g.accuracy, 0) / accuracy.length);
</script>

{#key databaseId}<Openings trees={openings} {range} {player} />{/key}

<section class="card" aria-labelledby="accuracy">
	<header>
		<h2 id="accuracy">Accuracy</h2>
	</header>
	{#if accuracy.length > 0}
		<p class="average">
			<strong>{Math.round(average)}%</strong>
			{#if accuracy.length > 1}average over {accuracy.length} games{:else}in 1 game{/if}
		</p>
		{#if accuracy.length > 1}
			{#key `${databaseId} ${range} ${time}`}<AccuracyChart games={accuracy} {href} />{/key}
		{/if}
	{:else if range !== 'latest'}
		<p class="muted">No analysed games in this time.</p>
	{:else}
		<p class="muted">Analyse games to see how accurate {player} plays, game by game.</p>
	{/if}
</section>

<style>
	.card {
		align-self: start;
	}
	.average {
		font-size: var(--text-s);
	}
	.average strong {
		margin-right: var(--space-1);
		font-size: 2rem;
		line-height: 1.1;
		letter-spacing: -0.03em;
	}
</style>
