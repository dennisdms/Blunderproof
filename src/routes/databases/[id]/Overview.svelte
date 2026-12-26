<script lang="ts">
	import { formatMonth } from '#lib/games.js';
	import { formatAgo } from '#lib/srs.js';
	import { TIME_CLASS_LABELS } from '#lib/targets.js';
	import type { PageData } from './$types';
	import { formatDay } from './format-day';
	import RatingChart from './RatingChart.svelte';
	import type { SyncStatus } from './sync-status';

	/** The Overview's cards about the player: who they are and how their games went, and their rating over time. */
	interface Props extends NonNullable<PageData['overview']> {
		database: PageData['database'];
		/** How its sync is going, followed while it runs. */
		status: SyncStatus;
		href: (game: string) => string;
	}
	let { database: d, status, ratings, results, href }: Props = $props();

	/** The speed picked, for as long as there are ratings at it; else the one played most. */
	let picked = $state<string>();
	const rating = $derived(ratings.find((r) => r.speed === picked) ?? ratings.at(0));
	const change = $derived(rating ? rating.now - rating.days[0].rating : 0);

	const OUTCOMES = [
		{ id: 'won', label: 'won' },
		{ id: 'drawn', label: 'drawn' },
		{ id: 'lost', label: 'lost' }
	] as const;
	type Tally = typeof results.all;
	const count = (t: Tally) => t.won + t.drawn + t.lost;
	const winRate = (t: Tally) => (count(t) ? `${Math.round((100 * t.won) / count(t))}%` : '—');
	const games = $derived(count(results.all));
</script>

<section class="card" aria-labelledby="player">
	<header>
		<div>
			<h1 id="player">
				{#if d.source === 'chesscom'}
					<svg viewBox="0 0 24 24" role="img" aria-label="From {d.sourceName}">
						<title>From {d.sourceName}</title>
						<path
							d="M12 2a4.6 4.6 0 0 0-2.9 8.2L7 11.6V13h2.8c-.2 2.7-1.3 4.4-3.5 5.9-.8.6-1.3 1.4-1.3 2.300V22h14v-.8c0-.9-.5-1.7-1.3-2.3-2.2-1.5-3.3-3.2-3.5-5.900H17v-1.400l-2.1-1.400A4.6 4.6 0 0 0 12 2Z"
						/>
					</svg>
				{/if}
				<span>{d.name}</span>
			</h1>
			<p class="muted" role="status">
				{#if status.running?.month}
					Syncing {formatMonth(status.running.month)} ({status.running.done + 1} of {status.running
						.total}){#if status.running.imported}, {status.running.imported} new so far{/if}…
				{:else if status.running}
					Syncing…
				{:else if status.queued}
					Waiting for another database’s sync…
				{:else}
					{d.syncedAt ? `Synced ${formatAgo(d.syncedAt)}` : 'Not synced yet'}
				{/if}
			</p>
		</div>
		{#if games > 0}<span class="muted count">{games} game{games === 1 ? '' : 's'}</span>{/if}
	</header>
	{#if games > 0}
		<p class="figure"><strong>{winRate(results.all)}</strong> won</p>
		<div class="bar" aria-hidden="true">
			{#each OUTCOMES as o (o.id)}
				{#if results.all[o.id]}<span class={o.id} style:flex-grow={results.all[o.id]}></span>{/if}
			{/each}
		</div>
		<p class="tally">
			{#each OUTCOMES as o (o.id)}<span>
					<b class={o.id}>{results.all[o.id]}</b>
					{o.label}
				</span>{/each}
		</p>
		<dl>
			<div>
				<dt>Won as White</dt>
				<dd>{winRate(results.white)}</dd>
			</div>
			<div>
				<dt>Won as Black</dt>
				<dd>{winRate(results.black)}</dd>
			</div>
			{#if rating}
				<div>
					<dt>Highest {TIME_CLASS_LABELS[rating.speed].toLowerCase()} rating</dt>
					<dd>{rating.best}</dd>
				</div>
			{/if}
			{#if results.bestWin}
				<div>
					<dt>Best win</dt>
					<dd>
						<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- resolved by the page -->
						<a href={href(results.bestWin.id)}>{results.bestWin.opponent}</a>
						{results.bestWin.rating}
					</dd>
				</div>
			{/if}
		</dl>
	{:else}
		<p class="muted">Finished games show here by how they went.</p>
	{/if}
</section>

<section class="card" aria-labelledby="rating">
	<header>
		<h2 id="rating">Rating</h2>
		{#if ratings.length > 1}
			<select
				aria-label="Speed the rating is for"
				value={rating?.speed}
				onchange={(e) => (picked = e.currentTarget.value)}
			>
				{#each ratings as r (r.speed)}
					<option value={r.speed}>{TIME_CLASS_LABELS[r.speed]}</option>
				{/each}
			</select>
		{:else if rating}
			<span class="muted">{TIME_CLASS_LABELS[rating.speed]}</span>
		{/if}
	</header>
	{#if rating}
		<p class="figure">
			<strong>{rating.now}</strong>
			{#if rating.days.length > 1}
				{change > 0 ? '+' : change < 0 ? '−' : '±'}{Math.abs(change)} since {formatDay(
					rating.days[0].at
				)}
			{/if}
		</p>
		{#if rating.days.length > 1}
			{#key rating.speed}<RatingChart days={rating.days} />{/key}
		{/if}
	{:else}
		<p class="muted">Rated games show here as a rating over time.</p>
	{/if}
</section>

<style>
	header:has(h1) {
		align-items: flex-start;
	}
	header > div {
		min-width: 0;
	}
	h1 {
		display: flex;
		align-items: center;
		gap: var(--space-2);
		margin: 0;
		font-size: var(--text-l);
	}
	h1 span {
		min-width: 0;
		overflow-wrap: anywhere;
	}
	h1 svg {
		flex: none;
		width: 1.25rem;
		height: 1.25rem;
		/* Chess.com's green. */
		fill: #81b64c;
	}
	header p {
		margin: 0;
	}
	.count {
		flex: none;
		line-height: 1.75rem;
	}
	.figure {
		font-size: var(--text-s);
	}
	.figure strong {
		margin-right: var(--space-1);
		font-size: 2rem;
		line-height: 1.1;
		letter-spacing: -0.03em;
	}
	.bar {
		display: flex;
		gap: 2px;
		height: 6px;
		margin: var(--space-2) 0;
		border-radius: 3px;
		overflow: hidden;
	}
	.bar .won {
		background: var(--green);
	}
	.bar .drawn {
		background: var(--fg-faint);
	}
	.bar .lost {
		background: var(--danger);
	}
	.tally {
		display: flex;
		justify-content: space-between;
		font-size: var(--text-s);
		color: var(--fg-muted);
	}
	.tally b {
		font-weight: 600;
		color: var(--fg);
	}
	.tally b.won {
		color: var(--green);
	}
	.tally b.lost {
		color: var(--danger);
	}
	dl {
		display: grid;
		gap: var(--space-2);
		margin: var(--space-3) 0 0;
		font-size: var(--text-s);
	}
	dl div {
		display: flex;
		justify-content: space-between;
		gap: var(--space-3);
	}
	dt {
		flex: none;
		color: var(--fg-muted);
	}
	dd {
		min-width: 0;
		margin: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		font-weight: 600;
	}
</style>
