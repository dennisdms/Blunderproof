<script lang="ts">
	import { resolve } from '$app/paths';
	import GameFilter from '#lib/components/GameFilter.svelte';
	import GameSummary from '#lib/components/GameSummary.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const filtered = $derived(
		Boolean(data.filter.timeClass || data.filter.result || data.filter.text)
	);
	const date = (at: Date | null) =>
		at
			? at.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' })
			: '—';
	type Review = (typeof data.reviews)[number];
	const opponent = (g: Review) => (g.side === 'white' ? g.black : g.white);
	const wrote = (n: number) => (n === 0 ? 'No notes' : `${n} note${n === 1 ? '' : 's'}`);
</script>

<svelte:head><title>Reviews · Blunderproof</title></svelte:head>

<div class="page">
	<div class="bar">
		<h1>Reviews</h1>
		{#if filtered || data.reviews.length > 0}
			<GameFilter filter={data.filter} label="Find a review">
				<input
					type="search"
					name="q"
					aria-label="Search opponents and notes"
					placeholder="Search opponents and notes"
					value={data.filter.text ?? ''}
				/>
			</GameFilter>
		{/if}
	</div>

	{#if data.reviews.length > 0}
		<ul class="items" aria-label="Reviews">
			{#each data.reviews as g (g.id)}
				<li>
					<GameSummary game={g}>
						{#if g.firstNote}<span class="note">“{g.firstNote}”</span>{/if}
					</GameSummary>
					<span class="when">
						<a
							href={resolve('/review/[id]', { id: g.id })}
							aria-label="Open the review against {opponent(g)}, {date(g.reviewedAt)}"
						>
							Reviewed {date(g.reviewedAt)}
						</a>
						<span>
							{wrote(g.notes)}{#if g.found !== null}, found {g.found} of {g.targets}{/if}
						</span>
					</span>
				</li>
			{/each}
		</ul>
	{:else if filtered}
		<div class="card empty">
			<p>No reviews match.</p>
			<p><a href={resolve('/reviews')}>Show all reviews</a></p>
		</div>
	{:else}
		<div class="card empty">
			<p>No reviews yet.</p>
			<p class="muted">
				Games you finish reviewing are kept here with your notes. Those waiting for you are in the
				<a href={resolve('/inbox')}>Inbox</a>.
			</p>
		</div>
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
	h1 {
		margin: 0;
	}
	input {
		width: 15rem;
		max-width: 100%;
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
	li {
		position: relative;
		display: grid;
		grid-template-columns: 4rem minmax(0, 1fr) auto;
		align-items: center;
		gap: var(--space-4);
		padding: var(--space-3) var(--space-4);
	}
	li + li {
		border-top: 1px solid var(--border);
	}
	li:hover {
		background: var(--bg-raised);
	}
	.note {
		overflow: hidden;
		white-space: nowrap;
		text-overflow: ellipsis;
		font-size: var(--text-s);
	}
	.when {
		display: grid;
		gap: 2px;
		font-size: var(--text-s);
		color: var(--fg-muted);
		text-align: right;
	}
	.when a {
		color: inherit;
	}
	/* The whole row opens the review. */
	.when a::after {
		content: '';
		position: absolute;
		inset: 0;
	}
	.empty p {
		margin: 0;
	}
	.empty p + p {
		margin-top: var(--space-2);
		font-size: var(--text-s);
	}
	/* On a phone, when it was goes under what it is. */
	@media (max-width: 640px) {
		li {
			grid-template-columns: 3.75rem minmax(0, 1fr);
			gap: var(--space-2) var(--space-3);
		}
		.when {
			grid-column: 2;
			text-align: left;
		}
		input {
			width: 100%;
		}
	}
</style>
