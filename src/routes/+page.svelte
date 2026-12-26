<script lang="ts">
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import { onMount } from 'svelte';
	import MiniBoard from '#lib/components/MiniBoard.svelte';
	import San from '#lib/components/San.svelte';
	import { formatTimeControl } from '#lib/games.js';
	import { formatInterval } from '#lib/srs.js';
	import type { PageProps } from './$types';
	import Streak from './Streak.svelte';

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
	const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;
	const waiting = $derived(
		[
			data.practice.moves > 0 && `${plural(data.practice.moves, 'move')} to practice`,
			data.review.games > 0 && `${plural(data.review.games, 'game')} to review`
		]
			.filter(Boolean)
			.join(' and ')
	);

	const deck = $derived(data.practice.next);
	const total = $derived(deck ? deck.due + deck.unseen + deck.learned : 0);
	const game = $derived(data.review.next);
	const opponent = $derived(game?.side === 'white' ? game.black : game?.white);
	const elo = $derived(game?.side === 'white' ? game.blackElo : game?.whiteElo);

	// A different lesson each day; the button goes on to the next.
	let skipped = $state(0);
	const today = $derived(Math.floor(Date.parse(data.streak.calendar.at(-1)!.day) / 86_400_000));
	const lesson = $derived(data.lessons.at((today + skipped) % (data.lessons.length || 1)));

	const RESULTS = { won: 'Won', lost: 'Lost', drawn: 'Drawn' } as const;
	const number = (ply: number) => `${Math.ceil(ply / 2)}${ply % 2 ? '.' : '…'}`;
	const date = (at: Date) => at.toLocaleDateString(undefined, { day: 'numeric', month: 'long' });

	// Two to a row; an odd one out has the last row to itself.
	const allGames = $derived(
		data.databases.length === 1
			? resolve('/databases/[id]', { id: data.databases[0].id })
			: resolve('/databases')
	);
</script>

<svelte:head><title>Home · Blunderproof</title></svelte:head>

<div class="home">
	<h1>{greeting}</h1>
	<p class="muted waiting">{waiting || 'Nothing waiting for you'}</p>

	<div class="cards next">
		<section class="card" aria-labelledby="practice">
			<header>
				<h2 id="practice">Practice next</h2>
				{#if data.practice.more > 0}
					<a href={resolve('/inbox')}>{plural(data.practice.more, 'more deck')}</a>
				{/if}
			</header>
			{#if deck}
				<div class="todo">
					<a
						class="board"
						href={resolve('/decks/(library)/[[id]]', { id: deck.id })}
						aria-label="Open {deck.name}"
					>
						<MiniBoard fen={deck.picture} orientation={deck.color} />
					</a>
					<div class="about">
						<h3>{deck.name}</h3>
						<span class="muted">{deck.color === 'white' ? 'White' : 'Black'} repertoire</span>
						<span>
							{#if deck.due > 0}<b>{deck.due} due</b>{/if}{deck.due > 0 && deck.newToday > 0
								? ', '
								: ''}{#if deck.newToday > 0}{deck.newToday} new{/if}
						</span>
						<div class="learned">
							<div class="track" aria-hidden="true">
								<div style:width="{(100 * (total - deck.unseen)) / total}%"></div>
							</div>
							<span class="muted">{total - deck.unseen} of {total} moves learned</span>
						</div>
						<form class="actions" method="POST" action="?/passDeck" use:enhance>
							<input type="hidden" name="id" value={deck.id} />
							<a class="button primary" href={resolve('/decks/[id]/practice', { id: deck.id })}>
								Practice
							</a>
							<button aria-label="Pass on {deck.name} for today">Pass</button>
						</form>
					</div>
				</div>
			{:else if data.practice.decks > 0}
				<p>
					You’re done for today.{#if data.practice.nextDue}
						The next move is due in {formatInterval(
							data.practice.nextDue.getTime() - Date.now()
						)}.{/if}
				</p>
				<div class="actions">
					<a class="button" href={resolve('/decks/(library)/[[id]]', {})}>Open decks</a>
				</div>
			{:else}
				<p>Build a deck of the moves you want to know, then practice them a little every day.</p>
				<div class="actions">
					<a class="button primary" href={resolve('/decks/(library)/new')}>New deck</a>
				</div>
			{/if}
		</section>

		<section class="card" aria-labelledby="review">
			<header>
				<h2 id="review">Review next</h2>
				{#if data.review.games > 1}
					<a href={resolve('/inbox')}>{plural(data.review.games - 1, 'more game')}</a>
				{/if}
			</header>
			{#if game}
				<div class="todo">
					<a
						class="board"
						href={resolve('/review/[id]', { id: game.id })}
						aria-label="Open the review"
					>
						<MiniBoard fen={game.fen} lastMove={game.lastMove} orientation={game.side} />
					</a>
					<div class="about">
						<h3>{opponent}</h3>
						<span class="muted">
							{[elo, game.timeClass, game.timeControl && formatTimeControl(game.timeControl)]
								.filter(Boolean)
								.join(', ')}
						</span>
						<span>
							<span class="swatch {game.side}" aria-hidden="true"></span>You {game.result ===
							'drawn'
								? 'drew'
								: (game.result ?? 'played')} as {game.side === 'white' ? 'White' : 'Black'}
						</span>
						<form class="actions" method="POST" action="?/pass" use:enhance>
							<input type="hidden" name="id" value={game.id} />
							<a class="button primary" href={resolve('/review/[id]', { id: game.id })}>Review</a>
							<button>Pass</button>
						</form>
					</div>
				</div>
			{:else if data.databases.length > 0}
				<p>No games are waiting. Open any game you’d like to learn from and press Review.</p>
				<div class="actions"><a class="button" href={allGames}>Open games</a></div>
			{:else}
				<p>Add your games from Chess.com to find where they went wrong, and why.</p>
				<div class="actions">
					<a class="button" href={resolve('/databases/new')}>Add your games</a>
				</div>
			{/if}
		</section>

		{#if lesson}
			<section class="card lesson" aria-labelledby="lesson">
				<header>
					<h2 id="lesson">A lesson you wrote</h2>
					{#if data.lessons.length > 1}
						<button aria-label="Another lesson" title="Another lesson" onclick={() => skipped++}>
							<svg viewBox="0 0 24 24" aria-hidden="true">
								<path d="M19 8a8 8 0 0 0-14.5 1.5M5 16a8 8 0 0 0 14.5-1.5" />
								<path d="M19.5 3.5V8H15M4.5 20.5V16H9" />
							</svg>
						</button>
					{/if}
				</header>
				<blockquote>{lesson.lesson}</blockquote>
				<a class="source" href={resolve('/review/[id]', { id: lesson.reviewId })}>
					<span class="thumb">
						<MiniBoard fen={lesson.fen} lastMove={lesson.lastMove} orientation={lesson.side} />
					</span>
					<span>
						<b>{number(lesson.ply)} <San san={lesson.san} /> against {lesson.opponent}</b>
						{#if lesson.reviewedAt}
							<span class="muted">Reviewed {date(lesson.reviewedAt)}</span>
						{/if}
					</span>
				</a>
			</section>
		{/if}
	</div>

	<div class="cards rest">
		{#if data.practice.decks > 0}
			<section class="card" aria-labelledby="streak">
				<header>
					<h2 id="streak">Streak</h2>
					<span class="muted">{plural(data.streak.week, 'move')} this week</span>
				</header>
				<Streak streak={data.streak} />
			</section>
		{/if}

		{#if data.causes.length > 0}
			<section class="card" aria-labelledby="causes">
				<header>
					<h2 id="causes">Why moves went wrong</h2>
					<span class="muted">Last 30 days</span>
				</header>
				<ul class="causes">
					{#each data.causes.slice(0, 4) as c, i (c.label)}
						<li class:most={i === 0}>
							<span>{c.label}</span><b>{c.n}</b>
							<div aria-hidden="true" style:width="{(100 * c.n) / data.causes[0].n}%"></div>
						</li>
					{/each}
				</ul>
			</section>
		{/if}

		{#if data.missed.length > 0}
			<section class="card" aria-labelledby="missed">
				<header>
					<h2 id="missed">Moves you keep missing</h2>
					<span class="muted">Last 90 days</span>
				</header>
				<ul class="boards">
					{#each data.missed as m (m.key)}
						<li>
							<a
								href="{resolve('/decks/[id]/lines', { id: m.deck.id })}?from={m.path.join(',')}"
								title="{m.deck.name}: practice from here"
							>
								<MiniBoard fen={m.fen} lastMove={m.lastMove} orientation={m.deck.color} />
								<!-- With only one deck, its name says nothing. -->
								<b>
									{#if data.practice.decks > 1}{m.deck.name}{:else if m.after}{number(
											m.path.length
										)}
										<San san={m.after} />{:else}First move{/if}
								</b>
								<span class="muted">Missed {m.misses} times</span>
							</a>
						</li>
					{/each}
				</ul>
			</section>
		{/if}

		{#if data.latest.length > 0}
			<section class="card" aria-labelledby="latest">
				<header>
					<h2 id="latest">Latest games</h2>
					<a href={allGames}>See all</a>
				</header>
				<ul class="boards">
					{#each data.latest as g (g.id)}
						<li>
							<a href={resolve('/databases/[id]/games/[game]', { id: g.databaseId, game: g.id })}>
								<MiniBoard fen={g.fen} lastMove={g.lastMove} orientation={g.side} />
								<b>{g.opponent}</b>
								<span class="muted">
									<span class="swatch {g.side}" aria-hidden="true"></span>{g.result
										? RESULTS[g.result]
										: 'Unfinished'}{#if g.accuracy !== undefined}, {Math.round(g.accuracy)}%{/if}
								</span>
							</a>
						</li>
					{/each}
				</ul>
			</section>
		{/if}
	</div>
</div>

<style>
	.home {
		container-type: inline-size;
		max-width: 84rem;
	}
	h1 {
		margin: 0;
	}
	.waiting {
		margin: var(--space-1) 0 var(--space-6);
	}
	.cards {
		display: grid;
		gap: var(--space-4);
		margin-bottom: var(--space-4);
	}
	.next {
		grid-template-columns: repeat(auto-fit, minmax(min(100%, 21rem), 1fr));
	}
	.rest {
		grid-template-columns: repeat(2, minmax(0, 1fr));
	}
	/* An odd one out has the last row to itself. */
	.rest section:last-child:nth-child(odd) {
		grid-column: 1 / -1;
	}
	h3 {
		margin: 0;
		font-size: var(--text-l);
		overflow-wrap: anywhere;
	}
	b {
		font-weight: 600;
	}
	section > p {
		margin: 0 0 var(--space-4);
		color: var(--fg-muted);
	}
	.todo {
		display: flex;
		gap: var(--space-4);
	}
	.board {
		flex: none;
		width: 9.25rem;
	}
	.about {
		flex: 1;
		min-width: 0;
		display: flex;
		flex-direction: column;
		gap: 0.1875rem;
		font-size: var(--text-s);
	}
	.learned {
		display: grid;
		gap: var(--space-1);
		margin-top: var(--space-1);
	}
	.track {
		height: 5px;
		border-radius: 3px;
		background: var(--bg-hover);
		overflow: hidden;
	}
	.track div {
		height: 100%;
		border-radius: 3px;
		background: var(--accent);
	}
	.actions {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2);
		margin-top: auto;
		padding-top: var(--space-2);
	}
	.swatch {
		display: inline-block;
		width: 0.75em;
		height: 0.75em;
		margin-right: 0.4em;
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
	.lesson header button {
		display: grid;
		padding: var(--space-1);
		border: none;
		background: none;
		color: var(--fg-muted);
	}
	.lesson svg {
		width: 1.0625rem;
		height: 1.0625rem;
		fill: none;
		stroke: currentColor;
		stroke-width: 1.7;
		stroke-linecap: round;
		stroke-linejoin: round;
	}
	blockquote {
		margin: 0 0 var(--space-4);
		font-family: ui-serif, Georgia, serif;
		font-size: 1.25rem;
		line-height: 1.4;
		overflow-wrap: anywhere;
	}
	.source {
		display: flex;
		align-items: center;
		gap: var(--space-3);
		margin-top: auto;
		color: var(--fg);
		font-size: var(--text-s);
	}
	.source > span:last-child {
		min-width: 0;
		display: grid;
	}
	.thumb {
		flex: none;
		width: 3.25rem;
	}
	ul {
		list-style: none;
		margin: 0;
		padding: 0;
	}
	.causes {
		display: grid;
		gap: var(--space-3);
		font-size: var(--text-s);
	}
	.causes li {
		display: grid;
		grid-template-columns: 1fr auto;
		gap: var(--space-1);
	}
	.causes div {
		grid-column: 1 / -1;
		height: 5px;
		border-radius: 3px;
		background: var(--fg-faint);
	}
	.causes .most div {
		background: var(--accent);
	}
	.boards {
		display: grid;
		grid-template-columns: repeat(5, minmax(0, 7.5rem));
		gap: var(--space-3);
	}
	.boards a {
		display: grid;
		color: var(--fg);
		font-size: var(--text-s);
		line-height: 1.4;
	}
	.boards a:hover {
		text-decoration: none;
	}
	.boards a:hover b {
		text-decoration: underline;
		text-underline-offset: 0.2em;
	}
	.boards b {
		margin-top: var(--space-2);
	}
	.boards b,
	.boards .muted {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	/* Room for two in the first row: the lesson goes under them. */
	@container (43rem <= width < 65rem) {
		.lesson {
			grid-column: 1 / -1;
		}
	}
	@media (max-width: 1000px) {
		.rest {
			grid-template-columns: minmax(0, 1fr);
		}
	}
	@media (max-width: 760px) {
		/* What to practice leads, its board as big as it gets. */
		section[aria-labelledby='practice'] .todo {
			flex-direction: column;
			text-align: center;
		}
		section[aria-labelledby='practice'] .board {
			width: min(70%, 16rem);
			margin: 0 auto;
		}
		section[aria-labelledby='practice'] .todo .button {
			flex: 1;
			padding-block: var(--space-2);
			font-size: var(--text-m);
		}
		.boards {
			grid-template-columns: repeat(5, 7rem);
			margin: 0 -1.125rem;
			padding: 0 1.125rem;
			overflow-x: auto;
			scrollbar-width: none;
		}
	}
</style>
