<script lang="ts">
	import { enhance } from '$app/forms';
	import { goto, invalidateAll } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { STATS_RANGES } from '#lib/accuracy.js';
	import MiniBoard from '#lib/components/MiniBoard.svelte';
	import Players from '#lib/components/Players.svelte';
	import Score from '#lib/components/Score.svelte';
	import TimeIcon from '#lib/components/TimeIcon.svelte';
	import { formatTimeControl } from '#lib/games.js';
	import { formatAgo } from '#lib/srs.js';
	import { resultFor, TIME_CLASS_LABELS, timeClass } from '#lib/targets.js';
	import type { PageProps } from './$types';
	import Head from './Head.svelte';
	import Overview from './Overview.svelte';
	import Settings from './Settings.svelte';
	import Stats from './Stats.svelte';
	import type { SyncStatus } from './sync-status';

	let { data, form }: PageProps = $props();

	const d = $derived(data.database);
	/** How its sync is going, which the top of the page follows while it runs. */
	let status = $derived<SyncStatus>(data.sync);
	const gameHref = (game: string) => resolve('/databases/[id]/games/[game]', { id: d.id, game });

	/** Narrows the games everything on the page covers, from its first page of them. */
	function setFilter(name: 'time' | 'range', value: string) {
		const url = new URL(page.url.href);
		if (value) url.searchParams.set(name, value);
		else url.searchParams.delete(name);
		url.searchParams.delete('page');
		// eslint-disable-next-line svelte/no-navigation-without-resolve -- this page
		void goto(url, { reset: false, replace: true });
	}

	// The games' accuracy and reviews follow the server while it has work here.
	$effect(() => {
		if (!data.working) return;
		const timer = setInterval(() => void invalidateAll(), 1000);
		return () => clearInterval(timer);
	});

	const SIDES = ['white', 'black'] as const;
	const date = (at: Date | null) =>
		at
			? at.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' })
			: '—';
</script>

<svelte:head><title>{d.name} · Blunderproof</title></svelte:head>

<div class="page">
	{#key d.id}
		<Head id={d.id} bind:status>
			<nav class="views" aria-label="Views">
				<!-- eslint-disable svelte/no-navigation-without-resolve -- resolved, with the view and filter added -->
				<a
					href="{resolve('/databases/[id]', { id: d.id })}{data.time ? `?time=${data.time}` : ''}"
					aria-current={data.stats ? undefined : 'page'}
				>
					Overview
				</a>
				<a
					href="{resolve('/databases/[id]', { id: d.id })}?view=stats{data.time
						? `&time=${data.time}`
						: ''}"
					aria-current={data.stats ? 'page' : undefined}
				>
					Stats
				</a>
				<!-- eslint-enable svelte/no-navigation-without-resolve -->
			</nav>
			{#snippet actions()}
				<Settings {data} />
			{/snippet}
		</Head>
		{#if data.speeds.length > 1 || data.stats}
			<div class="filters">
				{#if data.speeds.length > 1}
					<select
						aria-label="Time control"
						value={data.time ?? ''}
						onchange={(e) => setFilter('time', e.currentTarget.value)}
					>
						<option value="">Any time control</option>
						{#each data.speeds as s (s)}<option value={s}>{TIME_CLASS_LABELS[s]}</option>{/each}
					</select>
				{/if}
				{#if data.stats}
					<select
						aria-label="Games the stats cover"
						value={data.stats.range}
						onchange={(e) => setFilter('range', e.currentTarget.value)}
					>
						{#each STATS_RANGES as r (r.id)}<option value={r.id}>{r.label}</option>{/each}
					</select>
				{/if}
			</div>
		{/if}
	{/key}
	{#if d.syncError && d.syncErrorAt}
		<p class="error notice" role="alert">
			Last sync failed {formatAgo(d.syncErrorAt)}: {d.syncError}
		</p>
	{/if}

	{#if data.engineMissing}
		<p class="error notice" role="alert">
			The engine for new games isn’t installed any more. Pick another in the database’s settings.
		</p>
	{/if}
	{#if form?.analyzeError}<p class="error notice" role="alert">{form.analyzeError}</p>{/if}
	{#if form?.reviewError}<p class="error notice" role="alert">{form.reviewError}</p>{/if}

	{#if data.stats}
		<h1 class="sr-only">{d.name}</h1>
		<div class="cards">
			<Stats
				databaseId={d.id}
				player={d.username}
				stats={data.stats}
				time={data.time}
				href={gameHref}
			/>
		</div>
	{:else if data.overview}
		<div class="cards overview">
			<Overview
				database={d}
				{status}
				ratings={data.overview.ratings}
				results={data.overview.results}
				time={data.time}
			/>
		</div>

		<section class="card games" aria-labelledby="games">
			<header>
				<h2 id="games">Games</h2>
				<span class="muted">{data.total}</span>
			</header>
			{#if data.games.length === 0}
				<p class="muted">No games yet. Sync to import them.</p>
			{:else}
				<table>
					<thead>
						<tr>
							<th scope="col" class="board"><span class="hidden">Final position</span></th>
							<th scope="col" class="time"><span class="hidden">Time control</span></th>
							<th scope="col">Players</th>
							<th scope="col" class="result">Result</th>
							<th scope="col" class="n">Accuracy</th>
							<th scope="col" class="n moves">Moves</th>
							<th scope="col" class="n date">Date</th>
							<th scope="col"><span class="hidden">Review</span></th>
						</tr>
					</thead>
					<tbody>
						{#each data.games as g (g.id)}
							<tr>
								<td class="board">
									<MiniBoard fen={g.fen} lastMove={g.lastMove} orientation={g.side} />
								</td>
								<td class="time">
									<TimeIcon speed={timeClass(g.timeControl)} />
									<span class="control">{formatTimeControl(g.timeControl)}</span>
								</td>
								<td class="players">
									<a href={gameHref(g.id)}><Players game={g} /></a>
								</td>
								<td class="result">
									<Score result={resultFor(g.result, g.side)} side={g.side} />
								</td>
								<td class="n accuracy">
									{#if g.analysis?.status === 'done'}
										<span class="pair">
											{#each SIDES as side (side)}
												<span title="{g[side]}’s accuracy">
													{g.analysis[side]?.toFixed(1) ?? '—'}
												</span>
											{/each}
										</span>
									{:else if g.analysis}
										<span class="status" class:error={g.analysis.status === 'failed'}>
											{{ queued: 'queued', running: 'analysing…', failed: 'failed' }[
												g.analysis.status
											]}
										</span>
									{:else}
										<span class="muted">—</span>
									{/if}
								</td>
								<td class="n moves">{g.moves}</td>
								<td class="n date">{date(g.playedAt)}</td>
								<td class="n review">
									{#if g.review?.status === 'preparing'}
										<button disabled>Preparing…</button>
									{:else if g.review}
										<a
											class="button"
											class:primary={g.review.status !== 'reviewed'}
											href={resolve('/review/[id]', { id: g.review.id })}
										>
											{g.review.status === 'reviewed' ? 'Reviewed' : 'Review'}
										</a>
									{:else}
										<form method="POST" action="?/review" use:enhance>
											<input type="hidden" name="game" value={g.id} />
											<input type="hidden" name="engine" value={data.reviewEngine ?? ''} />
											<button class="primary">Review</button>
										</form>
									{/if}
								</td>
							</tr>
						{/each}
					</tbody>
				</table>
				{#if data.pages > 1}
					<form class="pages" method="GET" aria-label="Pages">
						{#if data.time}<input type="hidden" name="time" value={data.time} />{/if}
						{#if data.page > 1}
							<button class="link" name="page" value={data.page - 1}>Newer</button>
						{/if}
						<span class="muted">Page {data.page} of {data.pages}</span>
						{#if data.page < data.pages}
							<button class="link" name="page" value={data.page + 1}>Older</button>
						{/if}
					</form>
				{/if}
			{/if}
		</section>
	{/if}
</div>

<style>
	.page {
		max-width: 84rem;
	}
	.notice {
		margin: 0 0 var(--space-4);
		font-size: var(--text-s);
	}
	.cards {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(min(100%, 18rem), 1fr));
		gap: var(--space-4);
		margin-bottom: var(--space-4);
	}
	/* The rating gets the room the player's card doesn't need, or a row of its own when it's tight. */
	.overview {
		display: flex;
		flex-wrap: wrap;
	}
	.overview > :global(.card) {
		flex: 1 1 18rem;
	}
	.overview > :global(.card:last-child) {
		flex-grow: 3;
	}
	.cards :global(.card > p) {
		margin: 0;
	}
	/* What everything below keeps to. */
	.filters {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2);
		margin-bottom: var(--space-4);
		font-size: var(--text-s);
	}
	/* Two ways to look at the database, one at a time. */
	.views {
		display: inline-flex;
		gap: 2px;
		padding: 2px;
		border: 1px solid var(--border);
		border-radius: calc(var(--radius) + 2px);
		background: var(--bg-deep);
		font-size: var(--text-s);
		font-weight: 500;
	}
	.views a {
		padding: var(--space-1) var(--space-4);
		border-radius: var(--radius);
		color: var(--fg-muted);
	}
	.views a:hover {
		color: var(--fg);
		text-decoration: none;
	}
	.views a[aria-current='page'] {
		background: var(--bg-hover);
		color: var(--fg);
	}
	.games > header {
		justify-content: flex-start;
	}
	table {
		border-collapse: collapse;
		width: 100%;
	}
	th {
		text-align: left;
		font-size: var(--text-s);
		font-weight: 500;
		color: var(--fg-muted);
		padding: var(--space-2) var(--space-3);
		border-bottom: 1px solid var(--border);
	}
	td {
		padding: var(--space-2) var(--space-3);
		border-bottom: 1px solid var(--border);
		white-space: nowrap;
	}
	th.n,
	td.n {
		text-align: right;
	}
	tbody tr {
		position: relative;
	}
	tbody tr:last-child td {
		border-bottom: none;
	}
	tbody tr:hover {
		background: var(--bg-raised);
	}
	.hidden {
		position: absolute;
		width: 1px;
		height: 1px;
		overflow: hidden;
		clip-path: inset(50%);
	}
	td.board {
		width: 5.25rem;
		min-width: 5.25rem;
	}
	/* The time control, under an icon for how fast it is. */
	.time {
		width: 1%;
		text-align: center;
	}
	.control {
		font-size: var(--text-xs);
		color: var(--fg-muted);
	}
	/* White over Black, as are their points and accuracy beside them. */
	.players {
		width: 100%;
		max-width: 0;
	}
	.players a:hover {
		text-decoration: none;
	}
	/* The whole row opens the game. */
	.players a::after {
		content: '';
		position: absolute;
		inset: 0;
	}
	.pair {
		display: inline-grid;
		gap: 2px;
		vertical-align: middle;
	}
	.status {
		font-size: var(--text-s);
	}
	.status:not(.error) {
		color: var(--fg-muted);
	}
	/* Above the row's link. */
	.review > * {
		position: relative;
		z-index: 1;
	}
	.pages {
		display: flex;
		align-items: baseline;
		gap: var(--space-4);
		justify-content: center;
		margin-top: var(--space-3);
		font-size: var(--text-s);
	}
	@media (max-width: 900px) {
		th,
		td {
			padding-inline: var(--space-2);
		}
		.moves {
			display: none;
		}
	}
	/* On a phone the time, date and Review go under the players, leaving room for their names. */
	@media (max-width: 640px) {
		thead {
			display: none;
		}
		table,
		tbody {
			display: block;
		}
		tbody tr {
			display: grid;
			grid-template-columns: 3.75rem minmax(0, 1fr) auto auto;
			align-items: center;
			gap: var(--space-2) var(--space-3);
			padding: var(--space-3) 0;
			border-bottom: 1px solid var(--border);
		}
		tbody tr:last-child {
			border-bottom: none;
		}
		tbody td {
			padding: 0;
			border: none;
		}
		td.board,
		.time,
		.players {
			width: auto;
			min-width: 0;
			max-width: none;
		}
		.time {
			grid-row: 2;
			display: flex;
			align-items: center;
			gap: 0.125rem;
		}
		.time :global(svg) {
			width: 1rem;
			height: 1rem;
			margin: 0;
		}
		td.date {
			grid-column: 2;
			text-align: left;
			font-size: var(--text-s);
			color: var(--fg-muted);
		}
		.review {
			grid-column: 3 / -1;
		}
	}
</style>
