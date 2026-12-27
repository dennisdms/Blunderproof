<script lang="ts">
	import type { PageData } from './$types';
	import AccuracyChart from './AccuracyChart.svelte';

	/** The Stats side of a database's page: how accurate its player is, and what they win with. */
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

<section class="card" aria-labelledby="openings">
	<header>
		<h2 id="openings">Win rate by opening</h2>
		<span class="muted">Games won</span>
	</header>
	{#if openings.length > 0}
		<ul class="openings">
			{#each openings as o (o.name)}
				<li>
					<span class="opening" title={o.name}>
						{o.name}<span class="muted">, {o.games} game{o.games === 1 ? '' : 's'}</span>
					</span>
					<span class="track" aria-hidden="true"><span style:width="{o.won}%"></span></span>
					<b>{Math.round(o.won)}%</b>
				</li>
			{/each}
		</ul>
	{:else if range !== 'latest'}
		<p class="muted">No finished games in this time.</p>
	{:else}
		<p class="muted">Finished games show here by the opening they had.</p>
	{/if}
</section>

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
	.openings {
		list-style: none;
		margin: 0;
		padding: 0;
		display: grid;
		gap: var(--space-2);
		font-size: var(--text-s);
	}
	.openings li {
		display: grid;
		grid-template-columns: minmax(0, 1fr) 4.5rem 2.5rem;
		align-items: center;
		gap: var(--space-3);
	}
	.opening {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.openings b {
		text-align: right;
		font-weight: 600;
	}
	.track {
		height: 5px;
		border-radius: 3px;
		background: var(--bg-hover);
		overflow: hidden;
	}
	.track span {
		display: block;
		height: 100%;
		border-radius: 3px;
		background: var(--fg-muted);
	}
</style>
