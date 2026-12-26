<script lang="ts">
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import MiniBoard from '#lib/components/MiniBoard.svelte';
	import { formatTimeControl } from '#lib/games.js';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const filtered = $derived(Boolean(data.filter.timeClass || data.filter.result));
	const RESULTS = { won: 'Won', lost: 'Lost', drawn: 'Drawn' } as const;
	const VIEWS = [
		{ id: 'inbox', label: 'Waiting' },
		{ id: 'reviewed', label: 'Reviewed' },
		{ id: 'archived', label: 'Archived' }
	] as const;
	const date = (at: Date | null) =>
		at
			? at.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' })
			: '—';
	type Game = (typeof data.archived)[number];
	const opponent = (g: Game) => (g.side === 'white' ? g.black : g.white);
	const elo = (g: Game) => (g.side === 'white' ? g.blackElo : g.whiteElo);
	/** What's known of a game after its result, e.g. "10+5 as White, dmsdennis". */
	const about = (g: Game) =>
		[
			`${g.timeControl ? `${formatTimeControl(g.timeControl)} as` : 'As'} ${g.side === 'white' ? 'White' : 'Black'}`,
			g.databaseName
		]
			.filter(Boolean)
			.join(', ');
	const dueSince = (at: Date) =>
		at.toDateString() === new Date().toDateString() ? 'Due today' : `Due since ${date(at)}`;
	const cards = (d: { due: number; newToday: number }) =>
		[d.due > 0 && `${d.due} due`, d.newToday > 0 && `${d.newToday} new`].filter(Boolean).join(', ');
</script>

<svelte:head><title>Inbox · Blunderproof</title></svelte:head>

{#snippet game(g: Game)}
	<span class="board"><MiniBoard fen={g.fen} lastMove={g.lastMove} orientation={g.side} /></span>
	<div class="what">
		<span class="title">
			Game against {opponent(g)}
			{#if elo(g)}<span class="elo">{elo(g)}</span>{/if}
		</span>
		<span class="meta">
			{#if g.result}<span class="result {g.result}">{RESULTS[g.result]}</span>,{/if}
			{about(g)}
		</span>
	</div>
{/snippet}

<div class="page">
	<h1>Inbox</h1>

	<div class="bar">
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
		{/if}
	</div>

	{#if data.view === 'inbox'}
		{#if data.inbox.length === 0}
			<div class="card empty">
				{#if filtered}
					<p>No games to review match.</p>
				{:else}
					<p>Nothing waiting.</p>
					<p class="muted">
						<a href={resolve('/decks/(library)/[[id]]', {})}>Decks</a> show up here when they have
						moves due. For games, open any game in a <a href={resolve('/databases')}>database</a>
						and press <em>Review</em>, or turn on <em>Add newly synced games to Inbox</em> for a
						database and the games its syncs bring in show up here. Those wait {data.days} days.
					</p>
				{/if}
			</div>
		{:else}
			<ul class="items" aria-label="Waiting">
				{#each data.inbox as item (item.kind === 'deck' ? item.deck.id : item.game.id)}
					<li>
						{#if item.kind === 'deck'}
							{@const d = item.deck}
							<span class="board"><MiniBoard fen={item.picture} orientation={d.color} /></span>
							<div class="what">
								<a class="title" href={resolve('/decks/(library)/[[id]]', { id: d.id })}>
									{d.name}
								</a>
								<span class="meta"><span class="due">{cards(d)}</span>, plays {d.color}</span>
							</div>
							<span class="when">{dueSince(item.at)}</span>
							<div class="act">
								<a class="button primary" href={resolve('/decks/[id]/practice', { id: d.id })}>
									Practice
								</a>
							</div>
						{:else}
							{@const g = item.game}
							{@render game(g)}
							<span class="when">{date(g.playedAt)}</span>
							<div class="act">
								<form method="POST" action="?/archive" use:enhance>
									<input type="hidden" name="id" value={g.id} />
									<button class="quiet" aria-label="Archive {opponent(g)}, {date(g.playedAt)}">
										Archive
									</button>
								</form>
								<a
									class="button open"
									href={resolve('/review/[id]', { id: g.id })}
									aria-label="Review against {opponent(g)}"
								>
									Review
								</a>
							</div>
						{/if}
					</li>
				{/each}
			</ul>
		{/if}
	{:else if data.view === 'reviewed'}
		{#if data.reviewed.length === 0}
			<div class="card empty"><p>No reviews yet.</p></div>
		{:else}
			<ul class="items" aria-label="Reviewed">
				{#each data.reviewed as g (g.id)}
					<li>
						{@render game(g)}
						<span class="when">
							{#if g.found !== null}Found {g.found} of {g.targets}{/if}
							<span class="reviewed">Reviewed {date(g.reviewedAt)}</span>
						</span>
						<div class="act">
							<a
								class="button open"
								href={resolve('/review/[id]', { id: g.id })}
								aria-label="Open the review against {opponent(g)}"
							>
								Open
							</a>
						</div>
					</li>
				{/each}
			</ul>
		{/if}
	{:else if data.archived.length === 0}
		<div class="card empty"><p>Nothing archived.</p></div>
	{:else}
		<ul class="items" aria-label="Archived">
			{#each data.archived as g (g.id)}
				<li>
					{@render game(g)}
					<span class="when">{date(g.playedAt)}</span>
					<div class="act">
						<form method="POST" action="?/restore" use:enhance>
							<input type="hidden" name="id" value={g.id} />
							<button aria-label="Back to the inbox: {opponent(g)}, {date(g.playedAt)}">
								Back to the inbox
							</button>
						</form>
					</div>
				</li>
			{/each}
		</ul>
	{/if}
</div>

<style>
	.page {
		max-width: 64rem;
	}
	.bar {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-3);
		margin-bottom: var(--space-4);
	}
	.views {
		display: flex;
		padding: 3px;
		border: 1px solid var(--border);
		border-radius: calc(var(--radius) + 3px);
		background: var(--bg-panel);
	}
	.views a {
		padding: var(--space-1) var(--space-3);
		border-radius: var(--radius);
		color: var(--fg-muted);
		font-size: var(--text-s);
		font-weight: 500;
		text-decoration: none;
	}
	.views a:hover {
		color: var(--fg);
	}
	.views a[aria-current='page'] {
		background: var(--bg-hover);
		color: var(--fg);
	}
	.bar form {
		display: flex;
		gap: var(--space-2);
		font-size: var(--text-s);
	}
	.items {
		list-style: none;
		margin: 0;
		padding: 0;
		border: 1px solid var(--border);
		border-radius: var(--radius-l);
		background: var(--bg-panel);
		overflow: hidden;
	}
	.items li {
		position: relative;
		display: grid;
		grid-template-columns: 4rem minmax(0, 1fr) auto minmax(10rem, auto);
		align-items: center;
		gap: var(--space-4);
		padding: var(--space-3) var(--space-4);
	}
	.items li + li {
		border-top: 1px solid var(--border);
	}
	.items li:hover {
		background: var(--bg-raised);
	}
	.what {
		display: grid;
		gap: 2px;
		min-width: 0;
	}
	.title,
	.meta {
		overflow: hidden;
		white-space: nowrap;
		text-overflow: ellipsis;
	}
	.title {
		font-weight: 600;
		color: var(--fg);
	}
	/* The whole row opens the deck, or the game's review. */
	a.title::after,
	.open::after {
		content: '';
		position: absolute;
		inset: 0;
	}
	.elo {
		margin-left: var(--space-1);
		font-size: var(--text-s);
		font-weight: 400;
		color: var(--fg-muted);
	}
	.meta,
	.when {
		font-size: var(--text-s);
		color: var(--fg-muted);
	}
	.due {
		color: var(--accent);
		font-weight: 600;
	}
	.result {
		font-weight: 600;
	}
	.result.won {
		color: var(--green);
	}
	.result.lost {
		color: var(--danger);
	}
	.when {
		white-space: nowrap;
		text-align: right;
	}
	.reviewed {
		display: block;
	}
	.act {
		display: flex;
		align-items: center;
		justify-content: flex-end;
		gap: var(--space-2);
	}
	/* Above the row's link. */
	.act form,
	.act .primary {
		position: relative;
		z-index: 1;
	}
	.quiet:not(:hover) {
		background: none;
		border-color: transparent;
		color: var(--fg-muted);
	}
	.empty p {
		margin: 0;
	}
	.empty p + p {
		margin-top: var(--space-2);
		font-size: var(--text-s);
	}
	/* On a phone, when and what to do go under what it is. */
	@media (max-width: 640px) {
		.items li {
			grid-template-columns: 3.75rem minmax(0, 1fr) auto;
			gap: var(--space-2) var(--space-3);
		}
		.what {
			grid-column: 2 / -1;
		}
		.when {
			grid-column: 1 / 3;
			white-space: normal;
			text-align: left;
		}
		.act {
			grid-column: 3;
		}
	}
</style>
