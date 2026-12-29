<script lang="ts">
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import { onMount } from 'svelte';
	import MiniBoard from '#lib/components/MiniBoard.svelte';
	import { formatTimeControl } from '#lib/games.js';
	import { formatInterval } from '#lib/srs.js';
	import { TIME_CLASS_LABELS } from '#lib/targets.js';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	// The server can be in another timezone; the browser knows yours.
	// svelte-ignore state_referenced_locally
	let hour = $state(data.hour);
	onMount(() => {
		hour = new Date().getHours();
	});
	const greeting = $derived(
		hour >= 5 && hour < 12
			? 'Good morning'
			: hour >= 12 && hour < 18
				? 'Good afternoon'
				: 'Good evening'
	);

	const deck = $derived(data.practice.next);
	const game = $derived(data.review.next);
	const week = $derived(data.week);
	const played = $derived(week ? week.results.won + week.results.drawn + week.results.lost : 0);
	/** With several accounts, a speed's rating needs its player's name. */
	const accounts = $derived(new Set(week?.ratings.map((r) => r.player.toLowerCase())).size);

	const OUTCOMES = ['won', 'drawn', 'lost'] as const;
	const RESULTS = { won: 'Won', drawn: 'Drew', lost: 'Lost' } as const;
	const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;
	const signed = (n: number) => `${n > 0 ? '+' : n < 0 ? '−' : '±'}${Math.abs(n)}`;

	/** e.g. "Lost as Black, 15+10". */
	const about = (g: {
		result?: keyof typeof RESULTS;
		side: 'white' | 'black';
		timeControl: string | null;
	}) =>
		[
			`${g.result ? RESULTS[g.result] : 'Played'} as ${g.side === 'white' ? 'White' : 'Black'}`,
			g.timeControl && formatTimeControl(g.timeControl)
		]
			.filter(Boolean)
			.join(', ');

	type Loss = NonNullable<typeof week>['losses'][number];
	/** Why it's worth a look, where the game is analysed; otherwise what game it was. */
	function why(l: Loss) {
		if (!l.reason) return about(l);
		const { kind, ply } = l.reason;
		if (ply === undefined) return 'You were still winning at the end';
		const move = Math.ceil(ply / 2);
		return kind === 'winning'
			? `You were winning until move ${move}`
			: `You blundered on move ${move}`;
	}
</script>

<svelte:head><title>Home · Blunderproof</title></svelte:head>

<div class="home">
	<h1>{greeting}</h1>

	<section class="card today" aria-labelledby="today">
		<header>
			<h2 id="today">Today</h2>
			{#if data.streak > 0}
				<span class="muted">Practiced {plural(data.streak, 'day')} in a row</span>
			{/if}
		</header>
		{#if deck || game}
			<div class="todos">
				{#if deck}
					<div class="todo">
						<span class="thumb"><MiniBoard fen={deck.picture} orientation={deck.color} /></span>
						<div class="about">
							<h3>Practice {deck.name}</h3>
							<span class="muted">
								{[
									deck.due > 0 && `${plural(deck.due, 'move')} due`,
									deck.newToday > 0 && `${deck.newToday} new`
								]
									.filter(Boolean)
									.join(', ')}
							</span>
							{#if data.practice.more > 0}
								<a class="more" href={resolve('/inbox')}>
									{plural(data.practice.more, 'more deck')}
								</a>
							{/if}
						</div>
						<a class="button primary" href={resolve('/decks/[id]/practice', { id: deck.id })}>
							Practice
						</a>
					</div>
				{/if}
				{#if game}
					<div class="todo">
						<span class="thumb">
							<MiniBoard fen={game.fen} lastMove={game.lastMove} orientation={game.side} />
						</span>
						<div class="about">
							<h3>Review {game.side === 'white' ? game.black : game.white}</h3>
							<span class="muted">{about(game)}</span>
							{#if data.review.more > 0}
								<a class="more" href={resolve('/inbox')}>{plural(data.review.more, 'more game')}</a>
							{/if}
						</div>
						<a class="button" class:primary={!deck} href={resolve('/review/[id]', { id: game.id })}>
							Review
						</a>
					</div>
				{/if}
			</div>
		{:else if data.practice.decks > 0}
			<p>
				You’re done.{#if data.practice.nextDue}
					The next move is due in {formatInterval(
						data.practice.nextDue.getTime() - Date.now()
					)}.{/if}
			</p>
		{:else}
			<div class="start">
				<p>Build a deck of the moves you want to know, then practice them a little every day.</p>
				<a class="button primary" href={resolve('/decks/(library)/new')}>New deck</a>
			</div>
		{/if}
	</section>

	{#if week}
		<section class="card" aria-labelledby="week">
			<header>
				<h2 id="week">Your week</h2>
				<span class="muted">Last 7 days</span>
			</header>
			{#if played > 0}
				<div class="week">
					<div>
						<p class="figure"><strong>{played}</strong> game{played === 1 ? '' : 's'}</p>
						<div class="bar" aria-hidden="true">
							{#each OUTCOMES as o (o)}
								{#if week.results[o]}
									<span class={o} style:flex-grow={week.results[o]}></span>
								{/if}
							{/each}
						</div>
						<p class="tally">
							{#each OUTCOMES as o (o)}<span><b>{week.results[o]}</b> {o}</span>{/each}
						</p>
						<dl>
							{#each week.ratings as r (`${r.player} ${r.speed}`)}
								<div>
									<dt>
										{TIME_CLASS_LABELS[r.speed]} rating{#if accounts > 1}, {r.player}{/if}
									</dt>
									<dd>{r.now} <span class="muted">{signed(r.change)}</span></dd>
								</div>
							{/each}
						</dl>
					</div>
					<div class="worth">
						<h3>Losses worth reviewing</h3>
						{#if week.losses.length > 0}
							<ul class="losses">
								{#each week.losses as l (l.id)}
									<li>
										<a
											href="{resolve('/databases/[id]/games/[game]', {
												id: l.databaseId,
												game: l.id
											})}{l.reason?.ply ? `?ply=${l.reason.ply}` : ''}"
										>
											<span class="thumb">
												<MiniBoard fen={l.fen} lastMove={l.lastMove} orientation={l.side} />
											</span>
											<span class="about">
												<b>{l.opponent}</b>
												<span class="muted">{why(l)}</span>
											</span>
											<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6" /></svg>
										</a>
									</li>
								{/each}
							</ul>
						{:else}
							<p class="muted none">
								{week.results.lost > 0
									? 'They’re all reviewed or in your Inbox.'
									: 'You didn’t lose a game.'}
							</p>
						{/if}
					</div>
				</div>
			{:else}
				<p class="muted">No games in the last 7 days.</p>
			{/if}
		</section>
	{:else if data.databases.length > 0}
		<section class="card" aria-labelledby="yours">
			<header><h2 id="yours">Which games are yours?</h2></header>
			<p class="muted intro">
				Home shows how your week went. Other players’ games stay on their own pages. You can change
				this in a database’s settings.
			</p>
			<ul class="databases">
				{#each data.databases as d (d.id)}
					<li>
						<form method="POST" action="?/mine" use:enhance>
							<input type="hidden" name="id" value={d.id} />
							<span>{d.name} <span class="muted">{plural(d.games, 'game')}</span></span>
							<button aria-label="{d.name} is mine">Mine</button>
						</form>
					</li>
				{/each}
			</ul>
		</section>
	{:else}
		<section class="card" aria-labelledby="week">
			<header><h2 id="week">Your week</h2></header>
			<div class="start">
				<p>Add your games from Chess.com to see how your week went and which losses to review.</p>
				<a class="button" href={resolve('/databases/new')}>Add your games</a>
			</div>
		</section>
	{/if}
</div>

<style>
	.home {
		container-type: inline-size;
	}
	h3 {
		margin: 0;
		font-size: var(--text-body);
		overflow-wrap: anywhere;
	}
	b {
		font-weight: 600;
	}
	ul {
		list-style: none;
		margin: 0;
		padding: 0;
	}
	svg {
		flex: none;
		width: 1.125rem;
		height: 1.125rem;
		fill: none;
		stroke: var(--fg-muted);
		stroke-width: 2;
		stroke-linecap: round;
		stroke-linejoin: round;
	}
	.today {
		margin-bottom: var(--space-4);
	}
	.card > p,
	.start p,
	.tally {
		margin: 0;
	}
	.start {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-3);
	}
	.none {
		margin: 0;
		font-size: var(--text-s);
	}
	.intro {
		font-size: var(--text-m);
	}
	.todos {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: var(--space-4) var(--space-8);
	}
	/* On its own it has the whole row. */
	.todo:only-child {
		grid-column: 1 / -1;
	}
	.todo {
		display: flex;
		align-items: center;
		gap: var(--space-4);
	}
	.about {
		flex: 1;
		min-width: 0;
		display: grid;
		gap: 0.125rem;
		font-size: var(--text-s);
	}
	.thumb {
		flex: none;
		width: 4.5rem;
	}
	.more {
		justify-self: start;
	}
	.button {
		flex: none;
	}
	.week {
		display: grid;
		grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
		gap: var(--space-8);
	}
	.worth h3 {
		margin-bottom: var(--space-2);
		font-size: var(--text-m);
	}
	.bar {
		display: flex;
		gap: 2px;
		height: 6px;
		border-radius: 3px;
		overflow: hidden;
	}
	.won {
		background: var(--accent);
	}
	.drawn {
		background: var(--fg-faint);
	}
	.lost {
		background: var(--lost);
	}
	.tally {
		display: flex;
		gap: var(--space-4);
		font-size: var(--text-s);
		color: var(--fg-muted);
	}
	.tally b {
		color: var(--fg);
	}
	.figure {
		margin: 0 0 var(--space-2);
		font-size: var(--text-s);
	}
	.figure strong {
		margin-right: var(--space-1);
		font-size: 2rem;
		line-height: 1.1;
		letter-spacing: -0.03em;
	}
	.figure ~ .tally {
		margin-top: var(--space-2);
	}
	dl {
		display: grid;
		gap: var(--space-2);
		margin: var(--space-4) 0 0;
		font-size: var(--text-s);
	}
	dl div {
		display: flex;
		justify-content: space-between;
	}
	dt {
		color: var(--fg-muted);
	}
	dd {
		margin: 0;
		font-weight: 600;
	}
	dd .muted {
		display: inline-block;
		min-width: 2rem;
		font-weight: 400;
		text-align: right;
	}
	.losses a {
		display: flex;
		align-items: center;
		gap: var(--space-3);
		padding: var(--space-2) 0;
		color: var(--fg);
	}
	.losses a:hover {
		text-decoration: none;
	}
	.losses a:hover b {
		text-decoration: underline;
		text-underline-offset: 0.2em;
	}
	.losses li:last-child a {
		padding-bottom: 0;
	}
	.losses .thumb {
		width: 3.5rem;
	}
	.databases {
		margin-top: var(--space-3);
	}
	.databases form {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-3);
		padding: var(--space-2) 0;
		border-top: 1px solid var(--border);
	}
	.databases .muted {
		margin-left: var(--space-2);
		font-size: var(--text-s);
	}
	.databases li:last-child form {
		padding-bottom: 0;
	}
	@container (width < 44rem) {
		.todos {
			grid-template-columns: minmax(0, 1fr);
		}
		.week {
			grid-template-columns: minmax(0, 1fr);
			gap: var(--space-4);
		}
		.worth {
			padding-top: var(--space-4);
			border-top: 1px solid var(--border);
		}
		.todo {
			gap: var(--space-3);
		}
	}
</style>
