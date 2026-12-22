<script lang="ts">
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import { formatTimeControl } from '#lib/games.js';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const filtered = $derived(Boolean(data.filter.timeClass || data.filter.result));
	const RESULTS = { won: 'Won', lost: 'Lost', drawn: 'Draw' } as const;
	const VIEWS = [
		{ id: 'inbox', label: 'Waiting' },
		{ id: 'reviewed', label: 'Reviewed' },
		{ id: 'archived', label: 'Archived' }
	] as const;
	const date = (at: Date | null) =>
		at
			? at.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' })
			: '—';
	const opponent = (g: { side: string; white: string; black: string }) =>
		g.side === 'white' ? g.black : g.white;
	const dueSince = (at: Date) =>
		at.toDateString() === new Date().toDateString() ? 'Due today' : `Due since ${date(at)}`;
</script>

<svelte:head><title>Inbox · Blunderproof</title></svelte:head>

{#snippet players(g: (typeof data.archived)[number])}
	{@const white = g.side === 'white'}
	<td>
		{opponent(g)}{#if white ? g.blackElo : g.whiteElo}<span class="elo">
				{white ? g.blackElo : g.whiteElo}
			</span>{/if}
	</td>
	<td class="color">
		<span class="swatch {g.side}" aria-hidden="true"></span>{white ? 'White' : 'Black'}
	</td>
	<td class="result {g.result}">{g.result ? RESULTS[g.result] : '—'}</td>
	<td class="mono">{formatTimeControl(g.timeControl)}</td>
{/snippet}

<div class="page">
	<h1>Inbox</h1>
	<p class="muted intro">
		What’s waiting for you, newest first: decks with moves to practice, and games to review. Review
		any game from its page, or have a database put its new games here.
	</p>

	<nav class="views" aria-label="Inbox">
		{#each VIEWS as v (v.id)}
			<a
				href="{resolve('/inbox')}{v.id === 'inbox' ? '' : `?view=${v.id}`}"
				aria-current={data.view === v.id ? 'page' : undefined}
			>
				{v.label}
			</a>
		{/each}
	</nav>

	{#if data.view === 'inbox'}
		<div class="filters">
			<form method="GET" role="search" aria-label="Filter games">
				<select
					name="time"
					aria-label="Time control"
					value={data.filter.timeClass ?? ''}
					onchange={(e) => e.currentTarget.form?.requestSubmit()}
				>
					<option value="">Any time control</option>
					{#each data.timeClasses as t (t)}<option value={t}>
							{t[0].toUpperCase() + t.slice(1)}
						</option>{/each}
				</select>
				<select
					name="result"
					aria-label="Result"
					value={data.filter.result ?? ''}
					onchange={(e) => e.currentTarget.form?.requestSubmit()}
				>
					<option value="">Any result</option>
					{#each data.results as r (r)}<option value={r}>{RESULTS[r]}</option>{/each}
				</select>
				<noscript><button>Filter</button></noscript>
			</form>
			<span class="muted count-games">{data.inbox.length} waiting</span>
		</div>
		{#if data.inbox.length === 0}
			<div class="empty">
				{#if filtered}
					<p>No games to review match.</p>
				{:else}
					<p>Nothing waiting.</p>
					<p class="muted">
						<a href={resolve('/decks')}>Decks</a> show up here when they have moves due. For games,
						open any game in a <a href={resolve('/databases')}>database</a> and press
						<em>Review</em>, or turn on <em>Review new games</em> for a database and the games its
						syncs bring in show up here. Those wait {data.days} days.
					</p>
				{/if}
			</div>
		{:else}
			<ul class="panel items" aria-label="Waiting">
				{#each data.inbox as item (item.kind === 'deck' ? item.deck.id : item.game.id)}
					<li>
						{#if item.kind === 'deck'}
							{@const d = item.deck}
							<svg class="kind" viewBox="0 0 24 24" role="img" aria-label="Deck">
								<rect x="4" y="7" width="12" height="14" rx="1.5" />
								<path d="M8 3.5h10.5A1.5 1.5 0 0 1 20 5v13" />
							</svg>
							<div class="what">
								<a class="title" href={resolve('/decks/[id]', { id: d.id })}>{d.name}</a>
								<span class="meta">
									Plays {d.color}{#if d.due > 0}
										<span class="sep">·</span><span class="due">
											{d.due} due
										</span>{/if}{#if d.newToday > 0}
										<span class="sep">·</span>{d.newToday} new{/if}
								</span>
							</div>
							<span class="when">{dueSince(item.at)}</span>
							<a class="button primary" href={resolve('/decks/[id]/practice', { id: d.id })}>
								Practice
							</a>
						{:else}
							{@const g = item.game}
							{@const white = g.side === 'white'}
							<svg class="kind" viewBox="0 0 24 24" role="img" aria-label="Game to review">
								<circle cx="10.5" cy="10.5" r="6.5" />
								<path d="M15.5 15.5 20.5 20.5M8 10.5l2 2 3.5-4" />
							</svg>
							<div class="what">
								<span>
									<a class="title" href={resolve('/review/[id]', { id: g.id })}>
										Review against {opponent(g)}
									</a>{#if white ? g.blackElo : g.whiteElo}<span class="elo">
											{white ? g.blackElo : g.whiteElo}
										</span>{/if}
								</span>
								<span class="meta">
									<span class="swatch {g.side}" aria-hidden="true"></span>{white
										? 'White'
										: 'Black'}{#if g.result}
										<span class="sep">·</span><span class="result {g.result}">
											{RESULTS[g.result]}
										</span>{/if}{#if g.timeControl}
										<span class="sep">·</span>{formatTimeControl(
											g.timeControl
										)}{/if}{#if g.databaseName}
										<span class="sep">·</span>{g.databaseName}{/if}
								</span>
							</div>
							<span class="when">{date(g.playedAt)}</span>
							<form method="POST" action="?/archive" use:enhance>
								<input type="hidden" name="id" value={g.id} />
								<button class="link" aria-label="Archive {opponent(g)}, {date(g.playedAt)}">
									Archive
								</button>
							</form>
						{/if}
					</li>
				{/each}
			</ul>
		{/if}
	{:else if data.view === 'reviewed'}
		{#if data.reviewed.length === 0}
			<div class="empty"><p>No reviews yet.</p></div>
		{:else}
			<div class="panel">
				<table>
					<thead>
						<tr>
							<th scope="col">Reviewed</th>
							<th scope="col">Opponent</th>
							<th scope="col">Color</th>
							<th scope="col">Result</th>
							<th scope="col">Time</th>
							<th scope="col">Database</th>
							<th scope="col" class="n">Found</th>
						</tr>
					</thead>
					<tbody>
						{#each data.reviewed as g (g.id)}
							<tr>
								<td>
									<a href={resolve('/review/[id]', { id: g.id })}>{date(g.reviewedAt)}</a>
								</td>
								{@render players(g)}
								<td class="database">{g.databaseName ?? '—'}</td>
								<td class="n mono" title="Found on the first look">
									{g.targets ? `${g.found ?? 0} of ${g.targets}` : '—'}
								</td>
							</tr>
						{/each}
					</tbody>
				</table>
			</div>
		{/if}
	{:else if data.archived.length === 0}
		<div class="empty"><p>Nothing archived.</p></div>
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
						<th scope="col">Database</th>
						<th scope="col" aria-label="Actions"></th>
					</tr>
				</thead>
				<tbody>
					{#each data.archived as g (g.id)}
						<tr>
							<td>{date(g.playedAt)}</td>
							{@render players(g)}
							<td class="database">{g.databaseName ?? '—'}</td>
							<td class="n">
								<form method="POST" action="?/restore" use:enhance>
									<input type="hidden" name="id" value={g.id} />
									<button
										class="link"
										aria-label="Back to the inbox: {opponent(g)}, {date(g.playedAt)}"
									>
										Back to the inbox
									</button>
								</form>
							</td>
						</tr>
					{/each}
				</tbody>
			</table>
		</div>
	{/if}
</div>

<style>
	.page {
		max-width: 56rem;
	}
	h1 {
		margin: 0;
	}
	.intro {
		max-width: var(--measure);
		margin: var(--space-2) 0 var(--space-6);
		font-size: var(--text-s);
	}
	.views {
		display: flex;
		gap: var(--space-4);
		margin-bottom: var(--space-4);
		border-bottom: 1px solid var(--border);
	}
	.views a {
		padding: var(--space-2) 0;
		margin-bottom: -1px;
		border-bottom: 2px solid transparent;
		color: var(--fg-muted);
		font-size: var(--text-s);
		text-decoration: none;
	}
	.views a:hover {
		color: var(--fg);
	}
	.views a[aria-current='page'] {
		color: var(--fg);
		border-bottom-color: var(--accent);
	}
	.items {
		list-style: none;
		margin: 0;
		padding: 0;
	}
	.items li {
		display: grid;
		grid-template-columns: auto minmax(0, 1fr) auto 6.5rem;
		align-items: center;
		gap: var(--space-4);
		padding: var(--space-3) var(--space-4);
		border-bottom: 1px solid var(--border);
	}
	.items li:last-child {
		border-bottom: none;
	}
	.items li:hover {
		background: var(--bg-raised);
	}
	.kind {
		width: 1.25rem;
		height: 1.25rem;
		fill: none;
		stroke: var(--fg-faint);
		stroke-width: 1.5;
		stroke-linecap: round;
		stroke-linejoin: round;
	}
	.what {
		display: grid;
		gap: var(--space-1);
		min-width: 0;
	}
	.title {
		font-weight: 600;
		color: var(--fg);
	}
	.meta {
		overflow: hidden;
		white-space: nowrap;
		text-overflow: ellipsis;
		font-size: var(--text-s);
		color: var(--fg-muted);
	}
	.sep {
		margin: 0 0.4em;
		color: var(--fg-faint);
	}
	.due {
		color: var(--accent);
		font-weight: 700;
	}
	.when {
		font-size: var(--text-s);
		color: var(--fg-muted);
		white-space: nowrap;
	}
	.items li > :last-child {
		justify-self: end;
	}
	.items button {
		font-size: var(--text-s);
	}
	th.n,
	td.n {
		text-align: right;
	}
	.filters {
		display: flex;
		align-items: center;
		gap: var(--space-4);
		margin-bottom: var(--space-3);
	}
	.filters form {
		display: flex;
		gap: var(--space-2);
	}
	.count-games {
		margin-left: auto;
		font-size: var(--text-s);
	}
	.empty {
		max-width: var(--measure);
		padding: var(--space-4) var(--space-6);
		border: 1px solid var(--border);
		border-radius: var(--radius);
		background: var(--bg-panel);
	}
	.empty p {
		margin: 0;
	}
	.empty p + p {
		margin-top: var(--space-2);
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
	td.n {
		text-align: right;
	}
	td.n button {
		font-size: var(--text-s);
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
	.result.drawn {
		color: var(--fg-muted);
	}
	.mono {
		font-family: var(--mono);
		font-size: var(--text-s);
	}
	.database {
		color: var(--fg-muted);
		font-size: var(--text-s);
	}
	@media (max-width: 560px) {
		.items li {
			grid-template-columns: minmax(0, 1fr) auto;
			gap: var(--space-1) var(--space-3);
		}
		.kind {
			display: none;
		}
		.when {
			grid-row: 2;
			font-size: var(--text-xs);
		}
		th:nth-child(5),
		td:nth-child(5),
		th:nth-child(6),
		td:nth-child(6) {
			display: none;
		}
		th,
		td {
			padding-inline: var(--space-2);
		}
	}
</style>
