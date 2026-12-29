<script lang="ts">
	import { SvelteSet } from 'svelte/reactivity';
	import type { PageData } from './$types';

	/** The openings played most and how their games went; each opens into its variations. */
	type Openings = NonNullable<PageData['stats']>['openings'];
	let { openings }: { openings: Openings } = $props();

	const OUTCOMES = [
		{ id: 'won', label: 'Won' },
		{ id: 'drawn', label: 'Drawn' },
		{ id: 'lost', label: 'Lost' }
	] as const;
	/** The openings whose variations show. */
	const open = new SvelteSet<string>();
	const toggle = (name: string) => open.delete(name) || open.add(name);
	const percent = (share?: number) => (share === undefined ? '–' : `${Math.round(100 * share)}%`);
</script>

{#snippet results(t: Omit<Openings[number], 'name' | 'variations'>)}
	{#each OUTCOMES as o (o.id)}<td class="count" class:none={!t[o.id]}>{t[o.id]}</td>{/each}
	<td class="wide">
		<div class="bar" aria-hidden="true">
			{#each OUTCOMES as o (o.id)}
				{#if t[o.id]}<span class={o.id} style:flex-grow={t[o.id]}></span>{/if}
			{/each}
		</div>
	</td>
	<td class="rate">{percent(t.won / t.games)}</td>
	<td class="side">{percent(t.white)}</td>
	<td class="side">{percent(t.black)}</td>
{/snippet}

<section class="card" aria-labelledby="openings">
	<header><h2 id="openings">Top 5 openings</h2></header>
	{#if openings.length > 0}
		<table>
			<thead>
				<tr>
					<th scope="col">Opening</th>
					{#each OUTCOMES as o (o.id)}<th scope="col" class="count">{o.label}</th>{/each}
					<td class="wide"></td>
					<th scope="col">Win rate</th>
					<th scope="col" class="side">As White</th>
					<th scope="col" class="side">As Black</th>
				</tr>
			</thead>
			<tbody>
				{#each openings as o (o.name)}
					<tr>
						<th scope="row">
							{#if o.variations.length > 1}
								<button aria-expanded={open.has(o.name)} onclick={() => toggle(o.name)}>
									<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6" /></svg>
									{o.name}
								</button>
							{:else}
								<span class="name">{o.name}</span>
							{/if}
						</th>
						{@render results(o)}
					</tr>
					{#if open.has(o.name)}
						{#each o.variations as v (v.name)}
							<tr class="variation">
								<th scope="row"><span class="name">{v.name ?? 'Other lines'}</span></th>
								{@render results(v)}
							</tr>
						{/each}
					{/if}
				{/each}
			</tbody>
		</table>
	{:else}
		<p class="muted">No openings to show yet.</p>
	{/if}
</section>

<style>
	table {
		width: 100%;
		border-collapse: collapse;
		font-size: var(--text-s);
	}
	th,
	td {
		padding: 0 var(--space-2);
		text-align: right;
	}
	:is(th, td):first-child {
		padding-left: 0;
		text-align: left;
	}
	thead th {
		padding-bottom: var(--space-1);
		font-weight: 500;
		color: var(--fg-muted);
	}
	tbody tr:not(.variation) > * {
		height: var(--tap);
		border-top: 1px solid var(--border);
	}
	tbody th {
		font-weight: 600;
		line-height: 1.3;
	}
	button {
		display: flex;
		align-items: center;
		justify-content: flex-start;
		gap: var(--space-2);
		width: 100%;
		min-height: var(--tap);
		padding: 0;
		border: 0;
		background: none;
		font: inherit;
		text-align: left;
	}
	button:hover {
		color: var(--accent);
	}
	svg {
		flex: none;
		width: 1rem;
		height: 1rem;
		fill: none;
		stroke: var(--fg-muted);
		stroke-width: 2;
		stroke-linecap: round;
		stroke-linejoin: round;
		transition: rotate var(--ease);
	}
	[aria-expanded='true'] svg {
		rotate: 90deg;
	}
	/* In line with the names that open. */
	.name {
		display: block;
		padding-left: var(--space-6);
	}
	.count {
		width: 3.5rem;
	}
	.none {
		color: var(--fg-faint);
	}
	.wide {
		width: 34%;
		padding-inline: var(--space-4);
	}
	.rate {
		font-weight: 700;
	}
	.side {
		width: 5.5rem;
		color: var(--fg-muted);
	}
	.variation > * {
		height: 2rem;
		font-weight: 400;
		color: var(--fg-muted);
	}
	.variation:last-child > * {
		padding-bottom: var(--space-1);
	}
	.bar {
		display: flex;
		gap: 2px;
		height: 8px;
		border-radius: 4px;
		overflow: hidden;
	}
	.won {
		background: var(--best);
	}
	.drawn {
		background: var(--fg-faint);
	}
	.lost {
		background: var(--blunder);
	}
	@media (max-width: 760px) {
		.side,
		thead .wide {
			display: none;
		}
		/* The bar goes under the rest of its row, as wide as the card. */
		tr {
			display: grid;
			grid-template-columns: minmax(0, 1fr) 2.5rem 3.25rem 2.5rem 3.25rem;
			align-items: center;
		}
		thead tr {
			align-items: end;
		}
		tbody tr {
			padding-bottom: var(--space-3);
		}
		tbody tr:not(.variation) {
			border-top: 1px solid var(--border);
		}
		tbody tr:not(.variation) > *,
		.variation > * {
			height: auto;
			border-top: 0;
		}
		th,
		td {
			padding-inline: 0;
		}
		.count {
			width: auto;
		}
		tbody .wide {
			grid-row: 2;
			grid-column: 1 / -1;
			width: auto;
			padding-inline: 0;
		}
		button,
		.name {
			padding-block: var(--space-2);
		}
		tr:not(.variation) .name {
			display: flex;
			align-items: center;
			min-height: var(--tap);
		}
		.variation .name {
			padding-block: var(--space-1);
		}
		.variation .wide {
			padding-left: var(--space-6);
		}
		.variation:last-child > * {
			padding-bottom: 0;
		}
	}
	@media (prefers-reduced-motion: reduce) {
		svg {
			transition: none;
		}
	}
</style>
