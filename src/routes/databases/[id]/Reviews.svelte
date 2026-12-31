<script lang="ts">
	import { resolve } from '$app/paths';
	import DeleteReview from '#lib/components/DeleteReview.svelte';
	import MiniBoard from '#lib/components/MiniBoard.svelte';
	import Players from '#lib/components/Players.svelte';
	import Score from '#lib/components/Score.svelte';
	import TimeIcon from '#lib/components/TimeIcon.svelte';
	import { formatTimeControl } from '#lib/games.js';
	import { describeNotes } from '#lib/notes.js';
	import type { PageData } from './$types';

	type Review = NonNullable<PageData['reviews']>['list'][number];

	/** The finished reviews of a database's games, latest first, in place of its list of games. */
	interface Props {
		reviews: Review[];
		/** Where all of them are, when they're narrowed down. */
		all?: string;
	}
	let { reviews, all }: Props = $props();

	const date = (at: Date | null) =>
		at
			? at.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' })
			: '—';
	const opponent = (g: Review) => (g.side === 'white' ? g.black : g.white);
</script>

{#if reviews.length > 0}
	<ul class="items" aria-label="Reviews">
		{#each reviews as g (g.id)}
			<li>
				<span class="board">
					<MiniBoard fen={g.fen} lastMove={g.lastMove} orientation={g.side} />
				</span>
				<span class="time">
					<TimeIcon speed={g.timeClass} />
					<span class="control">{formatTimeControl(g.timeControl)}</span>
				</span>
				<Players game={g} />
				<Score result={g.result} side={g.side} />
				<span class="notes">
					{#if g.firstNote}<span class="note">“{g.firstNote}”</span>{/if}
					<span class="muted">{describeNotes(g)}</span>
				</span>
				<a
					class="when"
					href={resolve('/review/[id]/finished', { id: g.id })}
					aria-label="Open the review against {opponent(g)}, {date(g.reviewedAt)}"
				>
					{date(g.reviewedAt)}
				</a>
				<div class="act">
					<DeleteReview id={g.id} name="the review against {opponent(g)}, {date(g.reviewedAt)}" />
				</div>
			</li>
		{/each}
	</ul>
{:else if all}
	<p class="muted">
		No reviews match.
		<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- the page passes a resolved href -->
		<a href={all} data-sveltekit-reset="false" data-sveltekit-replacestate>Show all reviews</a>
	</p>
{:else}
	<p class="muted">No reviews yet. Games you finish reviewing are kept here with your notes.</p>
{/if}

<style>
	/* Rows as in a database's list of games, their columns lined up. */
	.items {
		list-style: none;
		margin: 0;
		display: grid;
		grid-template-columns: 4.5rem auto minmax(11rem, 4fr) auto minmax(0, 3fr) auto auto;
		column-gap: var(--space-4);
		padding: 0;
	}
	li {
		position: relative;
		display: grid;
		grid-column: 1 / -1;
		grid-template-columns: subgrid;
		align-items: center;
		padding: var(--space-3);
		border-radius: var(--radius-m);
		transition: background var(--ease);
	}
	li:hover {
		background: var(--bg-raised);
	}
	/* The time control, under an icon for how fast it is. */
	.time {
		text-align: center;
	}
	.control {
		font-size: var(--text-xs);
		color: var(--fg-muted);
	}
	.notes {
		display: grid;
		gap: 2px;
		min-width: 0;
		font-size: var(--text-s);
	}
	.note {
		overflow: hidden;
		white-space: nowrap;
		text-overflow: ellipsis;
	}
	.when {
		white-space: nowrap;
		text-align: right;
		color: var(--fg);
		text-decoration: none;
	}
	/* The whole row opens the review. */
	.when::after {
		content: '';
		position: absolute;
		inset: 0;
	}
	/* Asking whether to delete takes the place of the notes and date, so no column moves. */
	li:has(:global(.asking)) :is(.notes, .when) {
		display: none;
	}
	.act:has(:global(.asking)) {
		grid-column: 5 / -1;
	}
	/* Above the row's link. */
	.act {
		position: relative;
		z-index: 1;
	}
	/* With less room, the notes' start goes first. */
	@media (min-width: 641px) and (max-width: 900px) {
		.items {
			grid-template-columns: 4.5rem auto minmax(0, 1fr) repeat(4, auto);
		}
		.note {
			display: none;
		}
	}
	/* On a phone, the notes, time and date go under the players, leaving room for their names. */
	@media (max-width: 640px) {
		.items {
			display: block;
		}
		li {
			grid-template-columns: 3.75rem minmax(0, 1fr) auto;
			gap: var(--space-2) var(--space-3);
			padding: var(--space-3);
		}
		.board {
			grid-row: 1 / 3;
			align-self: start;
		}
		.board,
		.time {
			grid-column: 1;
		}
		.notes {
			grid-column: 2 / -1;
		}
		.time {
			grid-row: 3;
			display: flex;
			align-items: center;
			gap: 0.125rem;
		}
		.time :global(svg) {
			width: 1rem;
			height: 1rem;
			margin: 0;
		}
		.when {
			grid-column: 2;
			text-align: left;
			font-size: var(--text-s);
			color: var(--fg-muted);
		}
		.act {
			grid-column: 3;
		}
		.act:has(:global(.asking)) {
			grid-column: 2 / -1;
		}
	}
</style>
