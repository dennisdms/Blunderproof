<script lang="ts">
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import MiniBoard from '#lib/components/MiniBoard.svelte';
	import { setStatsListener } from './live-stats.js';
	import type { LayoutProps } from './$types';

	/*
	 * All decks are one page: the list, and beside it the deck that's open, or the form for a new
	 * one. On a phone it's one or the other.
	 */
	let { children, data }: LayoutProps = $props();

	// Edits to the open deck change its numbers until the server sends the list again.
	let decks = $derived(data.decks);
	setStatsListener((id, stats) => {
		decks = decks.map((d) => (d.id === id ? { ...d, ...stats } : d));
	});

	const creating = $derived(page.url.pathname === resolve('/decks/(library)/new'));
	const open = $derived((page.data as { deck?: { id: string } }).deck?.id);
</script>

<div class="library" class:detail={creating || page.params.id}>
	<div class="list">
		<div class="title">
			<h1>Decks</h1>
			<a class="button" href={resolve('/decks/(library)/new')}>
				<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>New deck
			</a>
		</div>
		<ul>
			{#each decks as deck (deck.id)}
				<li>
					<a
						href={resolve('/decks/(library)/[[id]]', { id: deck.id })}
						aria-current={!creating && open === deck.id ? 'page' : undefined}
					>
						<span class="picture">
							<MiniBoard fen={deck.picture} orientation={deck.color} />
						</span>
						<span class="what">
							<span class="name">{deck.name}</span>
							<span class="color">{deck.color === 'white' ? 'White' : 'Black'}</span>
						</span>
						{#if deck.due > 0}<span class="due">{deck.due} due</span>
						{:else if deck.newToday > 0}<span class="due">{deck.newToday} new</span>
						{:else if deck.learned + deck.unseen > 0}<span class="done">Done</span>
						{:else}<span class="done">Empty</span>{/if}
					</a>
				</li>
			{/each}
		</ul>
		{#if decks.length === 0}
			<p class="none muted">
				No decks yet. A deck is one repertoire for one color, like “Black against 1.e4”, drilled
				with spaced repetition.
			</p>
		{/if}
	</div>
	<div class="open">{@render children()}</div>
</div>

<style>
	.library {
		display: grid;
		grid-template-columns: 15.5rem minmax(0, 1fr);
		gap: var(--space-4);
	}
	.list {
		position: sticky;
		top: var(--space-4);
		display: flex;
		flex-direction: column;
		max-height: calc(100svh - 2 * var(--space-4));
	}
	.title {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-2);
		min-height: 3rem;
		padding-left: var(--space-2);
	}
	h1 {
		margin: 0;
	}
	.title .button {
		display: flex;
		align-items: center;
		gap: 0.375rem;
	}
	svg {
		width: 0.9375rem;
		height: 0.9375rem;
		fill: none;
		stroke: currentColor;
		stroke-width: 2;
		stroke-linecap: round;
	}
	ul {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: 2px;
		min-height: 0;
		overflow-y: auto;
		scrollbar-width: thin;
		scrollbar-color: var(--bg-hover) transparent;
	}
	li a {
		display: flex;
		align-items: center;
		gap: var(--space-3);
		padding: var(--space-2) var(--space-3) var(--space-2) var(--space-2);
		border-radius: var(--radius-m);
		transition: background var(--ease);
		color: var(--fg);
	}
	li a:hover {
		text-decoration: none;
		background: var(--bg-panel);
	}
	li a[aria-current='page'] {
		background: var(--accent-wash);
	}
	.picture {
		flex: none;
		width: 3.25rem;
	}
	.what {
		flex: 1;
		min-width: 0;
		display: grid;
		line-height: 1.35;
	}
	.name {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		font-weight: 600;
	}
	.color,
	.due,
	.done {
		font-size: var(--text-s);
		color: var(--fg-muted);
	}
	.due,
	.done {
		flex: none;
		font-weight: 600;
	}
	.due {
		color: var(--accent);
	}
	.none {
		padding: 0 var(--space-2);
	}
	.open {
		min-width: 0;
	}
	/* Too narrow for a list beside the board: the decks go in a row above it. */
	@media (max-width: 1100px) {
		.library {
			grid-template-columns: minmax(0, 1fr);
			gap: 0;
		}
		.list {
			position: static;
			max-height: none;
		}
		ul {
			flex-direction: row;
			overflow-x: auto;
		}
		li {
			flex: none;
			max-width: 15rem;
		}
	}
	@media (max-width: 760px) {
		ul {
			flex-direction: column;
		}
		li {
			max-width: none;
		}
		.library:not(.detail) .open,
		.detail .list {
			display: none;
		}
		/* No deck is open beside the list here. */
		li a[aria-current='page'] {
			background: none;
		}
		.list {
			padding: var(--space-4) var(--space-4) 0;
		}
		.title {
			padding-left: 0;
			margin-bottom: var(--space-2);
		}
	}
</style>
