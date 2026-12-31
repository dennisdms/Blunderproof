<script lang="ts">
	import { INITIAL_FEN } from 'chessops/fen';
	import { SvelteURL } from 'svelte/reactivity';
	import { enhance } from '$app/forms';
	import { goto, invalidateAll, preloadData } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { navigating, page } from '$app/state';
	import { STATS_RANGES } from '#lib/accuracy.js';
	import Back from '#lib/components/Back.svelte';
	import MiniBoard from '#lib/components/MiniBoard.svelte';
	import Players from '#lib/components/Players.svelte';
	import Score from '#lib/components/Score.svelte';
	import TimeIcon from '#lib/components/TimeIcon.svelte';
	import { RESULTS } from '#lib/game-filter.js';
	import { formatTimeControl } from '#lib/games.js';
	import { formatAgo } from '#lib/srs.js';
	import { resultFor, TIME_CLASS_LABELS, timeClass } from '#lib/targets.js';
	import type { PageProps } from './$types';
	import Head from './Head.svelte';
	import Overview from './Overview.svelte';
	import Reviews from './Reviews.svelte';
	import Settings from './Settings.svelte';
	import Stats from './Stats.svelte';
	import type { SyncStatus } from './sync-status';

	let { data, form }: PageProps = $props();

	const d = $derived(data.database);
	/** How its sync is going, which the top of the page follows while it runs. */
	let status = $derived<SyncStatus>(data.sync);
	const gameHref = (game: string) => resolve('/databases/[id]/games/[game]', { id: d.id, game });

	/** This page with one of the lists under the Overview, its time control kept. */
	function listHref(list: 'games' | 'reviews', time: string | undefined = data.time) {
		const params = [time && `time=${time}`, list === 'reviews' && 'list=reviews'];
		const query = params.filter(Boolean).join('&');
		return resolve('/databases/[id]', { id: d.id }) + (query && `?${query}`);
	}

	let listing = $state<HTMLElement>();
	/** Room kept for the list, so a shorter one doesn't pull the page, and the switch, down. */
	let room = $state(0);
	function keepRoom() {
		if (listing) room = Math.max(0, window.innerHeight - listing.getBoundingClientRect().top);
	}

	/** Narrows the games everything on the page covers, from its first page of them. */
	function setFilter(name: 'time' | 'range', value: string) {
		const url = new SvelteURL(page.url.href);
		if (value) url.searchParams.set(name, value);
		else url.searchParams.delete(name);
		url.searchParams.delete('pages');
		url.hash = '';
		// eslint-disable-next-line svelte/no-navigation-without-resolve -- this page
		void goto(url, { reset: false, replace: true });
	}

	/** What's under the last game listed. */
	let end = $state<HTMLElement>();
	let loading = $state(false);
	let failed = $state(false);
	/**
	 * Lists another page of games. How many are listed is in the address, so coming back to the page
	 * lists as many again, and they all follow the server.
	 */
	async function loadMore() {
		const from = page.url.href;
		const url = new SvelteURL(from);
		url.searchParams.set('pages', String(data.pages + 1));
		url.hash = '';
		loading = true;
		failed = false;
		try {
			// Loaded first: going there straight away would end on an error page if it fails.
			const loaded = await preloadData(url.href);
			if (navigating.to || page.url.href !== from) return;
			failed = loaded.type !== 'loaded';
			// eslint-disable-next-line svelte/no-navigation-without-resolve -- this page
			if (!failed) await goto(url, { reset: false, replace: true });
		} finally {
			loading = false;
		}
	}
	// Well before the last game comes into view, so there's rarely a wait.
	$effect(() => {
		if (!end || !data.more || loading || failed) return;
		const observer = new IntersectionObserver(
			([entry]) => {
				if (entry.isIntersecting) void loadMore();
			},
			{ rootMargin: '0px 0px 1200px' }
		);
		observer.observe(end);
		return () => observer.disconnect();
	});

	// The games' accuracy and reviews follow the server while it has work here.
	$effect(() => {
		if (!data.working) return;
		const timer = setInterval(() => void invalidateAll(), 1000);
		return () => clearInterval(timer);
	});

	const SIDES = ['white', 'black'] as const;

	/** Made up, for the rows on their way. */
	const STAND_IN = {
		white: 'opponent',
		black: 'player',
		whiteElo: 1500,
		blackElo: 1500,
		side: 'white'
	} as const;
	const date = (at: Date | null) =>
		at
			? at.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' })
			: '—';
</script>

<svelte:head><title>{d.name} · Blunderproof</title></svelte:head>

{#snippet actions()}
	<Settings {data} />
{/snippet}

<div>
	<div class="top">
		<Back href={resolve('/databases')} label="Databases" floating />
	</div>
	{#key d.id}
		<Head id={d.id} bind:status actions={data.stats ? undefined : actions}>
			<nav class="views segmented glass" aria-label="Views">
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
			{#snippet filters()}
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
			{/snippet}
		</Head>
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
		<div class="cards stats">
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

		<div bind:this={listing} style:min-height="{room}px">
			<section class="card games" aria-labelledby="games">
				<h2 id="games" class="sr-only">{data.reviews ? 'Reviews' : 'Games'}</h2>
				<div class="lists">
					<nav class="segmented inset" aria-label="Lists">
						<!-- eslint-disable svelte/no-navigation-without-resolve -- resolved, with the list and filter added -->
						<a
							href={listHref('games')}
							aria-current={data.reviews ? undefined : 'page'}
							data-sveltekit-reset="false"
							onclick={keepRoom}
						>
							Games
						</a>
						<a
							href={listHref('reviews')}
							aria-current={data.reviews ? 'page' : undefined}
							data-sveltekit-reset="false"
							onclick={keepRoom}
						>
							Reviews
						</a>
						<!-- eslint-enable svelte/no-navigation-without-resolve -->
					</nav>
					{#if data.reviews}
						<form
							method="GET"
							role="search"
							aria-label="Find a review"
							data-sveltekit-reset="false"
							data-sveltekit-replacestate
							onsubmit={keepRoom}
						>
							<input type="hidden" name="list" value="reviews" />
							{#if data.time}<input type="hidden" name="time" value={data.time} />{/if}
							<input
								type="search"
								name="q"
								aria-label="Search opponents and notes"
								placeholder="Search opponents and notes"
								value={data.reviews.text ?? ''}
							/>
							<select
								name="result"
								aria-label="Result"
								value={data.reviews.result ?? ''}
								onchange={(e) => e.currentTarget.form?.requestSubmit()}
							>
								<option value="">Any result</option>
								{#each Object.entries(RESULTS) as [r, name] (r)}<option value={r}>
										{name}
									</option>{/each}
							</select>
						</form>
					{/if}
				</div>
				{#if data.reviews}
					<Reviews
						reviews={data.reviews.list}
						all={data.reviews.text || data.reviews.result || data.time
							? listHref('reviews', '')
							: undefined}
					/>
				{:else if data.games.length === 0}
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
								<tr id="game-{g.id}">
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
											<span
												class="status"
												class:error={g.analysis.status === 'failed'}
												title={g.analysis.status === 'running' ? 'Analysing' : undefined}
											>
												{g.analysis.status === 'running'
													? `move ${g.analysis.move} of ${g.moves}`
													: g.analysis.status}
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
												href={g.review.status === 'reviewed'
													? resolve('/review/[id]/finished', { id: g.review.id })
													: resolve('/review/[id]', { id: g.review.id })}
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
							{#if data.more && !failed}
								{#each { length: 3 }, i (i)}
									<tr class="ghost loading" inert aria-hidden="true">
										<td class="board"><MiniBoard fen={INITIAL_FEN} /></td>
										<td class="time">
											<TimeIcon speed="rapid" />
											<span class="control">10+0</span>
										</td>
										<td class="players"><Players game={STAND_IN} /></td>
										<td class="result"><Score result="won" side="white" /></td>
										<td class="n accuracy">
											<span class="pair"><span>80.0</span><span>80.0</span></span>
										</td>
										<td class="n moves">30</td>
										<td class="n date">Jan 10, 2024</td>
										<td class="n review"><button disabled>Review</button></td>
									</tr>
								{/each}
							{/if}
						</tbody>
					</table>
					<div class="end" bind:this={end}>
						{#if data.more && failed}
							<span role="alert">Couldn’t load older games.</span>
							<button onclick={loadMore}>Try again</button>
						{:else if !data.more && data.pages > 1}
							<span class="muted">
								All {data.total}
								{data.time ? TIME_CLASS_LABELS[data.time].toLowerCase() : ''} games
							</span>
						{/if}
					</div>
				{/if}
			</section>
		</div>
	{/if}
</div>

<style>
	/* On a phone only: the way back, left of the views, and over the games as they scroll. */
	.top {
		display: none;
	}
	@media (max-width: 760px) {
		.top {
			position: sticky;
			z-index: 10;
			top: calc(var(--space-2) + env(safe-area-inset-top, 0px));
			display: flex;
			height: var(--tap);
			/* Level with the middle of the views, which are 8px taller. */
			margin: calc(4px - var(--space-2)) 0 calc(-4px - var(--tap));
			pointer-events: none;
		}
		.top > :global(.back) {
			pointer-events: auto;
		}
	}
	@media (max-width: 760px) {
		.views {
			margin-left: calc(var(--tap) + var(--space-3));
		}
	}
	.notice {
		margin: 0 0 var(--space-4);
		font-size: var(--text-s);
	}
	.cards {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-4);
		margin-bottom: var(--space-4);
	}
	.cards > :global(.card) {
		flex: 1 1 18rem;
	}
	/* Activity and accuracy share a row evenly; the rest take one each. */
	.stats > :global(.card:is(:first-child, :last-child)) {
		flex-basis: 100%;
	}
	.stats > :global(.card:is(:nth-child(2), :nth-child(3))) {
		flex: 1 1 min(100%, 26rem);
	}
	/* The rating gets the room the player's card doesn't need, or a row of its own when it's tight. */
	.overview > :global(.card:last-child) {
		flex-grow: 3;
	}
	.cards :global(.card > p) {
		margin: 0;
	}
	/* Two ways to look at the database, one at a time. */
	.views a {
		min-width: 7rem;
	}
	/* What the card lists, and what finds something in it, as near its edge as a study's tabs. */
	.lists {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-2) var(--space-3);
		margin: calc(-1 * var(--space-2)) calc(-1 * var(--space-2)) var(--space-3);
	}
	.lists form {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2);
		font-size: var(--text-s);
	}
	.lists input {
		width: 15rem;
		max-width: 100%;
	}
	/* As tall as the switch beside them, so it stays put from one list to the other. */
	@media (not (pointer: coarse)) and (min-width: 761px) {
		.lists form > :is(input[type='search'], select) {
			min-height: 2rem;
			padding-block: 0;
			border-radius: var(--radius-m);
			font-size: var(--text-s);
		}
	}
	@media (max-width: 640px) {
		.lists form {
			width: 100%;
		}
		.lists input {
			flex: 1;
			min-width: 0;
		}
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
	}
	td {
		padding: var(--space-2) var(--space-3);
		white-space: nowrap;
	}
	th.n,
	td.n {
		text-align: right;
	}
	tbody tr {
		position: relative;
		/* Coming back to a game's row, it's amid the others. */
		scroll-margin-top: 40vh;
	}
	td:first-child {
		border-radius: var(--radius-m) 0 0 var(--radius-m);
	}
	td:last-child {
		border-radius: 0 var(--radius-m) var(--radius-m) 0;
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
	/* Under the last game: that it's the last, or that the next ones didn't load. */
	.end {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: center;
		gap: var(--space-2) var(--space-4);
		font-size: var(--text-s);
	}
	.end:has(*) {
		padding: var(--space-4) 0 var(--space-2);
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
			margin: 0 calc(-1 * var(--space-2));
			padding: var(--space-3) var(--space-2);
			border-radius: var(--radius-m);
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
