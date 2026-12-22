<script lang="ts">
	import { enhance } from '$app/forms';
	import { invalidateAll } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { formatMonth, formatTimeControl } from '#lib/games.js';
	import { formatAgo } from '#lib/srs.js';
	import type { PageProps } from './$types';
	import AnalysisQueue from '../AnalysisQueue.svelte';
	import Sync from './Sync.svelte';

	let { data, form }: PageProps = $props();

	const d = $derived(data.database);
	let confirming = $state(false);

	// The queue and the games' analysis column follow the server while it has work here.
	$effect(() => {
		if (data.queue.length === 0) return;
		const timer = setInterval(() => void invalidateAll(), 1000);
		return () => clearInterval(timer);
	});

	/** The game's result for the database's player. */
	function outcome(result: string, side: 'white' | 'black') {
		if (result === '1/2-1/2') return { text: 'Draw', kind: 'draw' };
		if (result === '1-0' || result === '0-1') {
			const won = (result === '1-0') === (side === 'white');
			return { text: won ? 'Won' : 'Lost', kind: won ? 'won' : 'lost' };
		}
		return { text: '—', kind: '' };
	}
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
	{#if data.queue.length > 0}
		<section class="queue" aria-labelledby="queue">
			<h2 id="queue">Analysing</h2>
			<div class="panel">
				<AnalysisQueue analyses={data.queue} places />
			</div>
			<p class="muted notice">
				One game is analysed at a time, across all databases.
				<a href={resolve('/databases')}>See the whole queue</a>
			</p>
		</section>
	{/if}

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
						<th scope="col">Date</th>
						<th scope="col">Opponent</th>
						<th scope="col">Color</th>
						<th scope="col">Result</th>
						<th scope="col">Time</th>
						<th scope="col" class="n">Analysis</th>
					</tr>
				</thead>
				<tbody>
					{#each data.games as g (g.id)}
						{@const white = g.side === 'white'}
						{@const o = outcome(g.result, g.side)}
						<tr>
							<td>
								<a href={resolve('/databases/[id]/games/[game]', { id: d.id, game: g.id })}>
									{date(g.playedAt)}
								</a>
							</td>
							<td>
								{white ? g.black : g.white}{#if white ? g.blackElo : g.whiteElo}<span class="elo">
										{white ? g.blackElo : g.whiteElo}
									</span>{/if}
							</td>
							<td class="color">
								<span class="swatch {g.side}" aria-hidden="true"></span>{white ? 'White' : 'Black'}
							</td>
							<td class="result {o.kind}">{o.text}</td>
							<td class="mono">{formatTimeControl(g.timeControl)}</td>
							<td class="n analysis {g.analysis?.status}">
								{#if !g.analysis}
									<span class="muted">—</span>
								{:else if g.analysis.status === 'done'}
									{g.analysis.accuracy?.toFixed(1) ?? '—'}
								{:else}
									{{ queued: 'queued', running: 'analysing…', failed: 'failed' }[g.analysis.status]}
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
	.queue h2 {
		margin-top: 0;
	}
	.queue .notice {
		margin-top: var(--space-2);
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
	.analysis {
		font-family: var(--mono);
		font-size: var(--text-s);
	}
	.analysis.queued,
	.analysis.running {
		color: var(--fg-faint);
	}
	.analysis.failed {
		color: var(--danger);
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
		padding: var(--space-2) var(--space-4);
		border-bottom: 1px solid var(--border);
		white-space: nowrap;
	}
	tbody tr:last-child td {
		border-bottom: none;
	}
	tbody tr:hover {
		background: var(--bg-raised);
	}
	.elo {
		margin-left: var(--space-2);
		font-family: var(--mono);
		font-size: var(--text-xs);
		color: var(--fg-faint);
	}
	.color {
		color: var(--fg-muted);
	}
	.swatch {
		display: inline-block;
		width: 0.7em;
		height: 0.7em;
		margin-right: var(--space-2);
		border: 1px solid var(--fg-faint);
		border-radius: 2px;
		vertical-align: -0.05em;
	}
	.swatch.white {
		background: var(--eval-white);
	}
	.swatch.black {
		background: var(--eval-black);
	}
	.result.won {
		color: var(--fg);
		font-weight: 600;
	}
	.result.lost,
	.result.draw {
		color: var(--fg-muted);
	}
	.mono {
		font-family: var(--mono);
		font-size: var(--text-s);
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
	@media (max-width: 560px) {
		th:nth-child(5),
		td:nth-child(5) {
			display: none;
		}
		th,
		td {
			padding-inline: var(--space-2);
		}
	}
</style>
