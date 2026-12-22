<script lang="ts">
	import { resolve } from '$app/paths';
	import { formatInterval } from '#lib/srs.js';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const nextDue = (deck: (typeof data.decks)[number]) =>
		deck.due > 0
			? 'due now'
			: deck.nextDue
				? `next in ${formatInterval(deck.nextDue.getTime() - Date.now())}`
				: 'no moves yet';
</script>

<div class="page">
	<h1>Decks</h1>
	<p class="intro muted">
		A deck is one repertoire for one color, like “Black against 1.e4”, drilled with spaced
		repetition.
	</p>

	<ul class="grid">
		{#each data.decks as deck (deck.id)}
			<li>
				<a class="card" href={resolve('/decks/[id]', { id: deck.id })}>
					<span class="name">{deck.name}</span>
					<span class="color">Plays {deck.color}</span>
					<span class="stats">
						<span class:due={deck.due > 0}>{deck.due} due</span>
						<span>{deck.unseen} unseen</span>
						<span>{deck.learned} learned</span>
					</span>
					<span class="next" class:due={deck.due > 0}>{nextDue(deck)}</span>
				</a>
			</li>
		{/each}
		<li>
			<a class="card new" href={resolve('/decks/new')}>
				<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>
				<span>New deck</span>
			</a>
		</li>
	</ul>
</div>

<style>
	.page {
		max-width: 64rem;
	}
	.intro {
		margin-top: 0;
	}
	.grid {
		list-style: none;
		margin: var(--space-6) 0 0;
		padding: 0;
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(14rem, 1fr));
		gap: var(--space-4);
	}
	.card {
		display: flex;
		flex-direction: column;
		gap: var(--space-1);
		height: 100%;
		min-height: 7.5rem;
		padding: var(--space-4);
		border: 1px solid var(--border);
		border-radius: var(--radius);
		background: var(--bg-panel);
		color: var(--fg);
	}
	.card:hover {
		text-decoration: none;
		border-color: var(--border-strong);
		background: var(--bg-raised);
	}
	.name {
		font-weight: 600;
		overflow-wrap: anywhere;
	}
	.color {
		font-size: var(--text-s);
		color: var(--fg-muted);
	}
	.stats {
		margin-top: auto;
		display: flex;
		justify-content: space-between;
		gap: var(--space-2);
	}
	.stats,
	.next {
		font-family: var(--mono);
		font-size: var(--text-xs);
		color: var(--fg-faint);
	}
	.due {
		color: var(--accent);
		font-weight: 700;
	}
	.new {
		align-items: center;
		justify-content: center;
		gap: var(--space-2);
		border-style: dashed;
		border-color: var(--border-strong);
		background: none;
		color: var(--fg-muted);
		font-size: var(--text-s);
	}
	.new:hover {
		color: var(--accent);
		border-color: var(--accent);
		background: none;
	}
	.new svg {
		width: 1.75rem;
		height: 1.75rem;
		fill: none;
		stroke: currentColor;
		stroke-width: 1.6;
		stroke-linecap: round;
	}
</style>
