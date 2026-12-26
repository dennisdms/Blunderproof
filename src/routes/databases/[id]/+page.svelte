<script lang="ts">
	import { enhance } from '$app/forms';
	import { goto, invalidateAll } from '$app/navigation';
	import { page } from '$app/state';
	import { resolve } from '$app/paths';
	import { ACCURACY_RANGES } from '#lib/accuracy.js';
	import MiniBoard from '#lib/components/MiniBoard.svelte';
	import TimeIcon from '#lib/components/TimeIcon.svelte';
	import { formatTimeControl } from '#lib/games.js';
	import { formatAgo } from '#lib/srs.js';
	import { timeClass } from '#lib/targets.js';
	import type { PageProps, SubmitFunction } from './$types';
	import AccuracyChart from './AccuracyChart.svelte';
	import Head from './Head.svelte';

	let { data, form }: PageProps = $props();

	const d = $derived(data.database);
	const average = $derived(
		data.accuracy.reduce((sum, g) => sum + g.accuracy, 0) / data.accuracy.length
	);
	const gameHref = (game: string) => resolve('/databases/[id]/games/[game]', { id: d.id, game });
	/** Changes what the accuracy covers, leaving the rest of the page as it is. */
	function setRange(range: string) {
		const url = new URL(page.url.href);
		url.searchParams.set('accuracy', range);
		// eslint-disable-next-line svelte/no-navigation-without-resolve -- this page
		void goto(url, { reset: false, replace: true });
	}

	// The engine picked, kept while the page refreshes: only another usual one changes it.
	const usualEngine = $derived(d.analysisEngine ?? data.searchers[0]?.id);
	let engine = $derived(usualEngine);
	const toAnalyse = $derived((engine && data.toAnalyse[engine]) || 0);

	/** The database you're asked about deleting: going to another one mustn't carry it over. */
	let confirming = $state<string>();

	// The games' accuracy and reviews follow the server while it has work here.
	$effect(() => {
		if (!data.working) return;
		const timer = setInterval(() => void invalidateAll(), 1000);
		return () => clearInterval(timer);
	});

	/** Each side's points, and how the game went for the database's player. */
	function score(result: string, side: 'white' | 'black') {
		if (result === '1/2-1/2') {
			return { white: '½', black: '½', kind: 'draw', label: 'Drawn' };
		}
		if (result !== '1-0' && result !== '0-1') return undefined;
		const won = (result === '1-0') === (side === 'white');
		const [white, black] = result.split('-');
		return {
			white,
			black,
			...(won ? { kind: 'won', label: 'Won' } : { kind: 'lost', label: 'Lost' })
		};
	}
	const SIDES = ['white', 'black'] as const;
	const date = (at: Date | null) =>
		at
			? at.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' })
			: '—';

	/** Saves without resetting the form, which would flip its switches back for a moment. */
	const keep: SubmitFunction =
		() =>
		({ update }) =>
			update({ reset: false });
</script>

<svelte:head><title>{d.name} · Blunderproof</title></svelte:head>

<div class="page">
	{#key d.id}
		<Head database={d} sync={data.sync}>
			{#if data.searchers.length > 0}
				<button
					form="automation"
					formaction="?/analyzeAll"
					disabled={toAnalyse === 0}
					title={toAnalyse === 0
						? 'No games left to analyse'
						: `${toAnalyse} game${toAnalyse === 1 ? '' : 's'} to analyse`}
				>
					Analyse all games
				</button>
			{/if}
		</Head>
	{/key}
	{#if d.syncError && d.syncErrorAt}
		<p class="error notice" role="alert">
			Last sync failed {formatAgo(d.syncErrorAt)}: {d.syncError}
		</p>
	{/if}

	{#if data.engineMissing}
		<p class="error notice" role="alert">
			The engine for new games isn’t installed any more. Pick another engine.
		</p>
	{/if}
	{#if form?.analyzeError}<p class="error notice" role="alert">{form.analyzeError}</p>{/if}
	{#if form?.reviewError}<p class="error notice" role="alert">{form.reviewError}</p>{/if}

	<div class="cards">
		<section class="card" aria-labelledby="accuracy">
			<header>
				<h2 id="accuracy">Accuracy</h2>
				{#if data.accuracy.length > 0 || data.range !== 'latest'}
					<select
						aria-label="Games the accuracy covers"
						value={data.range}
						onchange={(e) => setRange(e.currentTarget.value)}
					>
						{#each ACCURACY_RANGES as r (r.id)}<option value={r.id}>{r.label}</option>{/each}
					</select>
				{/if}
			</header>
			{#if data.accuracy.length > 0}
				<p class="average">
					<strong>{Math.round(average)}%</strong>
					{#if data.accuracy.length > 1}average over {data.accuracy.length} games{:else}in 1 game{/if}
				</p>
				{#if data.accuracy.length > 1}
					{#key `${d.id} ${data.range}`}<AccuracyChart
							games={data.accuracy}
							href={gameHref}
						/>{/key}
				{/if}
			{:else if data.range !== 'latest'}
				<p class="muted">No analysed games in this time.</p>
			{:else}
				<p class="muted">Analyse games to see how accurate {d.username} plays, game by game.</p>
			{/if}
		</section>

		<section class="card" aria-labelledby="openings">
			<header>
				<h2 id="openings">Win rate by opening</h2>
				<span class="muted">Games won</span>
			</header>
			{#if data.openings.length > 0}
				<ul class="openings">
					{#each data.openings as o (o.name)}
						<li>
							<span class="opening" title={o.name}>
								{o.name}<span class="muted">, {o.games} game{o.games === 1 ? '' : 's'}</span>
							</span>
							<span class="track" aria-hidden="true"><span style:width="{o.won}%"></span></span>
							<b>{Math.round(o.won)}%</b>
						</li>
					{/each}
				</ul>
			{:else}
				<p class="muted">Finished games show here by the opening they had.</p>
			{/if}
		</section>

		<section class="card" aria-labelledby="automation-title">
			<header><h2 id="automation-title">Automation</h2></header>
			<div class="switches">
				<form method="POST" action="?/autoSync" use:enhance={keep}>
					<label>
						<span>
							Sync every hour
							<span class="muted">
								{#if d.autoSync && data.nextSync}Next at {data.nextSync.toLocaleTimeString(
										undefined,
										{ hour: 'numeric', minute: '2-digit' }
									)}{:else}Fetches your new games{/if}
							</span>
						</span>
						<input
							class="switch"
							type="checkbox"
							name="autoSync"
							checked={d.autoSync}
							onchange={(e) => e.currentTarget.form?.requestSubmit()}
						/>
					</label>
					<noscript><button>Save</button></noscript>
				</form>
				{#if data.searchers.length > 0}
					<form id="automation" method="POST" action="?/automation" use:enhance={keep}>
						<label>
							<span>
								Analyse newly synced games <span class="muted">For accuracy and mistakes</span>
							</span>
							<input
								class="switch"
								type="checkbox"
								name="autoAnalyze"
								checked={d.autoAnalyze}
								onchange={(e) => e.currentTarget.form?.requestSubmit()}
							/>
						</label>
						<label>
							<span>
								Add newly synced games to Inbox <span class="muted">To review, once analysed</span>
							</span>
							<input
								class="switch"
								type="checkbox"
								name="autoReview"
								checked={d.autoReview}
								onchange={(e) => e.currentTarget.form?.requestSubmit()}
							/>
						</label>
						<div class="engine">
							<span class="muted">Engine</span>
							<select
								name="engine"
								aria-label="Engine for new games"
								bind:value={engine}
								onchange={(e) =>
									(d.autoAnalyze || d.autoReview) && e.currentTarget.form?.requestSubmit()}
							>
								{#if d.analysisEngine && !data.searchers.some((e) => e.id === d.analysisEngine)}
									<option value={d.analysisEngine} disabled>
										{d.analysisEngine} (not installed)
									</option>
								{/if}
								{#each data.searchers as e (e.id)}<option value={e.id}>{e.name}</option>{/each}
							</select>
						</div>
						<noscript><button>Save</button></noscript>
					</form>
				{:else}
					<p class="muted">
						<a href={resolve('/settings')}>Install an engine</a> to analyse new games.
					</p>
				{/if}
			</div>
		</section>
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
						{@const s = score(g.result, g.side)}
						<tr>
							<td class="board">
								<MiniBoard fen={g.fen} lastMove={g.lastMove} orientation={g.side} />
							</td>
							<td class="time">
								<TimeIcon speed={timeClass(g.timeControl)} />
								<span class="control">{formatTimeControl(g.timeControl)}</span>
							</td>
							<td class="players">
								<a href={gameHref(g.id)}>
									{#each SIDES as side (side)}
										{@const elo = side === 'white' ? g.whiteElo : g.blackElo}
										<span class="player">
											<span class="swatch {side}" title={side === 'white' ? 'White' : 'Black'}
											></span>
											<span class="name" class:you={side === g.side}>{g[side]}</span>
											{#if elo}<span class="elo">{elo}</span>{/if}
										</span>
									{/each}
								</a>
							</td>
							<td class="result">
								{#if s}
									<span class="pair"><span>{s.white}</span><span>{s.black}</span></span>
									<span class="outcome {s.kind}">{s.label}</span>
								{:else}
									<span class="muted">—</span>
								{/if}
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
					{#if data.range !== 'latest'}
						<input type="hidden" name="accuracy" value={data.range} />
					{/if}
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

	<section class="danger-zone">
		{#if confirming === d.id}
			<form method="POST" action="?/delete" use:enhance>
				<span>Delete {d.name}? Its games go too, unless another database has them.</span>
				<button class="danger">Delete</button>
				<button type="button" onclick={() => (confirming = undefined)}>Cancel</button>
			</form>
		{:else}
			<button class="link" onclick={() => (confirming = d.id)}>Delete database</button>
		{/if}
	</section>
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
	.card > p {
		margin: 0;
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
	.switches,
	.switches form {
		display: grid;
		gap: var(--space-3);
		font-size: var(--text-s);
	}
	.switches p {
		margin: 0;
	}
	.switches label {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-3);
		cursor: pointer;
	}
	.switches label .muted {
		display: block;
		font-size: var(--text-xs);
	}
	.engine {
		display: flex;
		align-items: center;
		gap: var(--space-2);
	}
	.engine select {
		flex: 1;
		min-width: 0;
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
	.players a {
		display: grid;
		gap: 2px;
		color: var(--fg);
		text-decoration: none;
	}
	/* The whole row opens the game. */
	.players a::after {
		content: '';
		position: absolute;
		inset: 0;
	}
	.player {
		display: flex;
		align-items: center;
		gap: var(--space-2);
		min-width: 0;
	}
	.name {
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.name.you {
		font-weight: 600;
	}
	.elo {
		font-size: var(--text-s);
		color: var(--fg-muted);
	}
	.swatch {
		flex: none;
		width: 0.75em;
		height: 0.75em;
		border-radius: 2px;
		box-shadow: 0 0 0 1px var(--fg-faint);
	}
	.swatch.white {
		background: var(--eval-white);
	}
	.swatch.black {
		background: var(--eval-black);
	}
	.pair {
		display: inline-grid;
		gap: 2px;
		vertical-align: middle;
	}
	.outcome {
		margin-left: var(--space-2);
		font-size: var(--text-s);
		font-weight: 600;
	}
	.outcome.won {
		color: var(--green);
	}
	.outcome.draw {
		color: var(--fg-muted);
	}
	.outcome.lost {
		color: var(--danger);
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
	.danger-zone {
		margin-top: var(--space-8);
		font-size: var(--text-s);
	}
	.danger-zone form {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		gap: var(--space-3);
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
		.outcome {
			margin-left: var(--space-1);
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
