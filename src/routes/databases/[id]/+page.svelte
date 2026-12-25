<script lang="ts">
	import { enhance } from '$app/forms';
	import { invalidateAll } from '$app/navigation';
	import { resolve } from '$app/paths';
	import TimeIcon from '#lib/components/TimeIcon.svelte';
	import { formatMonth, formatTimeControl } from '#lib/games.js';
	import { formatAgo } from '#lib/srs.js';
	import { timeClass } from '#lib/targets.js';
	import type { PageProps } from './$types';
	import Sync from './Sync.svelte';

	let { data, form }: PageProps = $props();

	const d = $derived(data.database);
	let confirming = $state(false);

	// The games' accuracy and reviews follow the server while it has work here.
	$effect(() => {
		if (!data.working) return;
		const timer = setInterval(() => void invalidateAll(), 1000);
		return () => clearInterval(timer);
	});

	/** Each side's points, and how the game went for the database's player. */
	function score(result: string, side: 'white' | 'black') {
		if (result === '1/2-1/2') {
			return { white: '½', black: '½', kind: 'draw', label: 'Draw', symbol: '=' };
		}
		if (result !== '1-0' && result !== '0-1') return undefined;
		const won = (result === '1-0') === (side === 'white');
		const [white, black] = result.split('-');
		return {
			white,
			black,
			...(won
				? { kind: 'won', label: 'Won', symbol: '+' }
				: { kind: 'lost', label: 'Lost', symbol: '−' })
		};
	}
	const SIDES = ['white', 'black'] as const;
	const date = (at: Date | null) =>
		at
			? at.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' })
			: '—';
</script>

<svelte:head><title>{d.name} · Blunderproof</title></svelte:head>

<div class="page">
	<p class="crumb"><a href={resolve('/databases')}>Databases</a> /</p>
	<div class="head">
		<h1>{d.name}</h1>
		<p class="meta muted">
			<span>{d.sourceName} · {d.username}</span>
			<span class="classes">{d.timeClasses.join(', ')}</span>
			<span>
				{d.syncedThrough
					? `Through ${formatMonth(d.syncedThrough)}`
					: 'Not synced yet'}{#if d.syncedAt}, synced {formatAgo(d.syncedAt)}{/if}
			</span>
		</p>
		{#if d.syncError && d.syncErrorAt}
			<p class="error sync-error" role="alert">
				Last sync failed {formatAgo(d.syncErrorAt)}: {d.syncError}
			</p>
		{/if}
		<div class="controls">
			<Sync id={d.id} status={data.sync} />
			<div class="switches">
				<form method="POST" action="?/autoSync" use:enhance>
					<label class="switch">
						<input
							type="checkbox"
							name="autoSync"
							checked={d.autoSync}
							onchange={(e) => e.currentTarget.form?.requestSubmit()}
						/>
						Sync automatically{#if d.autoSync && data.nextSync}<span class="muted next">
								· next {data.nextSync.toLocaleTimeString(undefined, {
									hour: 'numeric',
									minute: '2-digit'
								})}
							</span>{/if}
					</label>
					<noscript><button>Save</button></noscript>
				</form>
				{#if data.searchers.length > 0}
					<form class="automation" method="POST" action="?/automation" use:enhance>
						<div class="row">
							<label class="switch">
								<input
									type="checkbox"
									name="autoAnalyze"
									checked={d.autoAnalyze}
									onchange={(e) => e.currentTarget.form?.requestSubmit()}
								/>
								Analyse new games with
							</label>
							<select
								name="engine"
								aria-label="Engine for new games"
								value={d.analysisEngine ?? data.searchers[0].id}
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
						<label class="switch">
							<input
								type="checkbox"
								name="autoReview"
								checked={d.autoReview}
								onchange={(e) => e.currentTarget.form?.requestSubmit()}
							/>
							Review new games <span class="muted">once analysed</span>
						</label>
						<button class="link" formaction="?/analyzeAll">Analyse all games</button>
						<noscript><button>Save</button></noscript>
					</form>
				{:else}
					<span class="muted switch">
						<a href={resolve('/settings')}>Install an engine</a> to analyse new games.
					</span>
				{/if}
			</div>
		</div>
	</div>

	{#if data.engineMissing}
		<p class="error notice" role="alert">
			The engine for new games isn’t installed any more. Pick another engine.
		</p>
	{/if}
	{#if form?.analyzeError}<p class="error notice" role="alert">{form.analyzeError}</p>{/if}
	{#if form?.reviewError}<p class="error notice" role="alert">{form.reviewError}</p>{/if}

	<div class="filters">
		<form method="GET" role="search">
			<input
				type="search"
				name="opponent"
				value={data.opponent}
				placeholder="Opponent"
				aria-label="Filter by opponent"
			/>
		</form>
		<span class="muted count">{data.total} game{data.total === 1 ? '' : 's'}</span>
	</div>

	{#if data.games.length === 0}
		<p class="muted">{data.opponent ? 'No games match.' : 'No games yet. Sync to import them.'}</p>
	{:else}
		<div class="panel">
			<table>
				<thead>
					<tr>
						<th scope="col" class="time"><span class="hidden">Time control</span></th>
						<th scope="col">Players</th>
						<th scope="col" class="c">Result</th>
						<th scope="col" class="c">Accuracy</th>
						<th scope="col" class="c moves">Moves</th>
						<th scope="col" class="n date">Date</th>
						<th scope="col"><span class="hidden">Review</span></th>
					</tr>
				</thead>
				<tbody>
					{#each data.games as g (g.id)}
						{@const s = score(g.result, g.side)}
						<tr>
							<td class="time">
								<TimeIcon speed={timeClass(g.timeControl)} />
								<span class="control">{formatTimeControl(g.timeControl)}</span>
							</td>
							<td class="players">
								<a href={resolve('/databases/[id]/games/[game]', { id: d.id, game: g.id })}>
									{#each SIDES as side (side)}
										{@const elo = side === 'white' ? g.whiteElo : g.blackElo}
										<span class="player">
											<span
												class="swatch {side}"
												class:winner={s?.[side] === '1'}
												title={side === 'white' ? 'White' : 'Black'}
											></span>
											<span class="name">{g[side]}</span>
											{#if elo}<span class="elo">({elo})</span>{/if}
										</span>
									{/each}
								</a>
							</td>
							<td class="c">
								{#if s}
									<span class="result">
										<span class="pair"><span>{s.white}</span><span>{s.black}</span></span>
										<span class="outcome {s.kind}" role="img" aria-label={s.label} title={s.label}>
											{s.symbol}
										</span>
									</span>
								{:else}
									<span class="muted">—</span>
								{/if}
							</td>
							<td class="c accuracy">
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
							<td class="c moves">{g.moves}</td>
							<td class="n date">{date(g.playedAt)}</td>
							<td class="n review">
								{#if g.review?.status === 'preparing'}
									<button disabled>Preparing…</button>
								{:else if g.review}
									<a
										class="button"
										class:primary={g.review.status === 'inbox'}
										href={resolve('/review/[id]', { id: g.review.id })}
									>
										{g.review.status === 'reviewed' ? 'Reviewed' : 'Review'}
									</a>
								{:else}
									<form method="POST" action="?/review" use:enhance>
										<input type="hidden" name="game" value={g.id} />
										<input type="hidden" name="engine" value={data.reviewEngine ?? ''} />
										<button>Review</button>
									</form>
								{/if}
							</td>
						</tr>
					{/each}
				</tbody>
			</table>
		</div>
		{#if data.pages > 1}
			<form class="pages" method="GET" aria-label="Pages">
				{#if data.opponent}<input type="hidden" name="opponent" value={data.opponent} />{/if}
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

	<section class="danger-zone">
		{#if confirming}
			<form method="POST" action="?/delete" use:enhance>
				<span>Delete {d.name}? Its games go too, unless another database has them.</span>
				<button class="danger">Delete</button>
				<button type="button" onclick={() => (confirming = false)}>Cancel</button>
			</form>
		{:else}
			<button class="link" onclick={() => (confirming = true)}>Delete database</button>
		{/if}
	</section>
</div>

<style>
	.page {
		max-width: 56rem;
	}
	.crumb {
		margin: 0 0 var(--space-1);
		font-size: var(--text-s);
		color: var(--fg-faint);
	}
	.head {
		display: grid;
		gap: var(--space-2);
		margin-bottom: var(--space-6);
	}
	h1 {
		margin: 0;
	}
	.meta {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-1) var(--space-4);
		margin: 0;
		font-size: var(--text-s);
	}
	.classes {
		text-transform: capitalize;
	}
	.sync-error {
		margin: 0;
		font-size: var(--text-s);
	}
	.controls {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		justify-content: space-between;
		gap: var(--space-2) var(--space-6);
	}
	.switches {
		display: grid;
		gap: var(--space-2);
		justify-items: start;
	}
	.switches form,
	.automation .row {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		gap: var(--space-2);
	}
	.switches form.automation {
		display: grid;
		justify-items: start;
	}
	.switch,
	.switches select {
		font-size: var(--text-s);
	}
	.next {
		margin-left: var(--space-1);
	}
	.notice {
		margin: 0 0 var(--space-3);
		font-size: var(--text-s);
	}
	th.n,
	td.n {
		text-align: right;
	}
	th.c,
	td.c {
		text-align: center;
	}
	.filters {
		display: flex;
		align-items: center;
		gap: var(--space-4);
		margin-bottom: var(--space-3);
	}
	.count {
		margin-left: auto;
		font-size: var(--text-s);
	}
	.panel {
		border: 1px solid var(--border);
		border-radius: var(--radius);
		background: var(--bg-panel);
		overflow: hidden;
	}
	table {
		border-collapse: collapse;
		width: 100%;
	}
	th {
		text-align: left;
		font-family: var(--mono);
		font-size: var(--text-xs);
		font-weight: 500;
		letter-spacing: 0.06em;
		text-transform: uppercase;
		color: var(--fg-faint);
		padding: var(--space-2) var(--space-4);
		background: var(--bg-deep);
		border-bottom: 1px solid var(--border);
	}
	td {
		padding: var(--space-3) var(--space-4);
		border-bottom: 1px solid var(--border);
		white-space: nowrap;
	}
	tbody tr {
		position: relative;
	}
	tbody tr:nth-child(even) {
		background: var(--bg);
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
	/* The time control, under an icon for how fast it is. */
	.time {
		width: 1%;
		text-align: center;
	}
	.control {
		font-size: var(--text-xs);
		font-weight: 600;
		color: var(--fg-muted);
	}
	/* White over Black, as are their points and accuracy beside them. */
	.players {
		width: 100%;
		max-width: 0;
	}
	.players a {
		display: grid;
		gap: var(--space-1);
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
		font-weight: 600;
	}
	.elo {
		color: var(--fg-muted);
	}
	.swatch {
		flex: none;
		width: 0.8em;
		height: 0.8em;
		border-radius: 2px;
		box-shadow: 0 0 0 1px var(--fg-faint);
	}
	.swatch.white {
		background: var(--eval-white);
	}
	.swatch.black {
		background: var(--eval-black);
	}
	.swatch.winner {
		box-shadow: 0 0 0 2px var(--green);
	}
	.pair {
		display: inline-grid;
		gap: var(--space-1);
		font-weight: 600;
	}
	.result {
		display: inline-flex;
		align-items: center;
		gap: var(--space-3);
	}
	.outcome {
		display: grid;
		place-items: center;
		width: 1.1rem;
		height: 1.1rem;
		border-radius: 3px;
		background: var(--fg-muted);
		color: var(--bg-deep);
		font-weight: 700;
		line-height: 1;
	}
	.outcome.won {
		background: var(--green);
	}
	.outcome.lost {
		background: var(--danger);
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
		margin-top: var(--space-12);
		font-size: var(--text-s);
	}
	.danger-zone form {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		gap: var(--space-3);
	}
	@media (max-width: 720px) {
		th,
		td {
			padding-inline: var(--space-2);
		}
		.moves {
			display: none;
		}
	}
	/* On a phone the date and Review go under the players, leaving room for their names. */
	@media (max-width: 560px) {
		thead {
			display: none;
		}
		table,
		tbody {
			display: block;
		}
		tbody tr {
			display: grid;
			grid-template-columns: 3.5rem minmax(0, 1fr) auto auto;
			align-items: center;
			gap: var(--space-2);
			padding: var(--space-3) var(--space-2);
			border-bottom: 1px solid var(--border);
		}
		tbody tr:last-child {
			border-bottom: none;
		}
		tbody td {
			padding: 0;
			border: none;
		}
		.time,
		.players {
			width: auto;
			max-width: none;
		}
		.accuracy {
			min-width: 3rem;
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
