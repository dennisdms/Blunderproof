<script lang="ts">
	import { resolve } from '$app/paths';
	import type { PageData } from './$types';
	import AccuracyChart from './AccuracyChart.svelte';
	import Activity from './Activity.svelte';
	import Numbers from './Numbers.svelte';
	import Openings from './Openings.svelte';
	import Tactics from './Tactics.svelte';

	/** The Stats side of a database's page: simple numbers, when its player plays, how accurate they are, and what they open with. */
	interface Props {
		databaseId: string;
		player: string;
		/** It's the user's own. */
		mine: boolean;
		stats: NonNullable<PageData['stats']>;
		/** The speed the page keeps to, if one is picked. */
		time: PageData['time'];
		href: (game: string) => string;
	}
	let { databaseId, player, mine, stats, time, href }: Props = $props();

	const { range, numbers, activity, accuracy, tactics, openings } = $derived(stats);
	const average = $derived(accuracy.reduce((sum, g) => sum + g.accuracy, 0) / accuracy.length);
</script>

<Numbers {numbers} {range} />

<Activity days={activity} />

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
	{:else if range !== 'latest' && range !== 'all'}
		<p class="muted">No analysed games in this time.</p>
	{:else}
		<p class="muted">Analyse games to see how accurate {player} plays, game by game.</p>
	{/if}
</section>

<Tactics
	{tactics}
	{range}
	{player}
	{mine}
	href="{resolve('/databases/[id]/tactics', { id: databaseId })}?range={range}{time
		? `&time=${time}`
		: ''}"
/>

{#key databaseId}<Openings {openings} />{/key}

<style>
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
