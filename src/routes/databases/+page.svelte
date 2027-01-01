<script lang="ts">
	import { invalidateAll } from '$app/navigation';
	import { resolve } from '$app/paths';
	import SourceIcon from '#lib/components/SourceIcon.svelte';
	import { formatMonth } from '#lib/games.js';
	import { formatAgo } from '#lib/srs.js';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const busy = $derived(data.jobs > 0);
	// Kept up to date while the server is working.
	$effect(() => {
		if (!busy) return;
		const timer = setInterval(() => void invalidateAll(), 1000);
		return () => clearInterval(timer);
	});
</script>

<svelte:head><title>Databases · Blunderproof</title></svelte:head>

<section class="card" aria-labelledby="databases">
	<header>
		<h1 id="databases">Databases</h1>
		<a class="button primary" href={resolve('/databases/new')}>
			<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>New database
		</a>
	</header>
	{#if data.databases.length > 0}
		<table>
			<thead>
				<tr>
					<th scope="col" class="source"><span class="sr-only">Source</span></th>
					<th scope="col">Name</th>
					<th scope="col" class="n">Games</th>
					<th scope="col" class="n through">Through</th>
					<th scope="col" class="n">Synced</th>
				</tr>
			</thead>
			<tbody>
				{#each data.databases as d (d.id)}
					<tr>
						<td class="source">
							<SourceIcon source={d.source} size="1.5rem" label={d.sourceName} />
						</td>
						<td class="name">
							<a href={resolve('/databases/[id]', { id: d.id })}>{d.name}</a>
							<!-- The player, where the database has a name of its own. -->
							{#if d.name !== d.username}<small>{d.username}</small>{/if}
						</td>
						<td class="n">{d.games.toLocaleString('en')}</td>
						<td class="n through">{d.syncedThrough ? formatMonth(d.syncedThrough) : '—'}</td>
						<td class="n">
							{#if d.syncError}<span class="error">Failed</span>
							{:else if d.syncedAt}{formatAgo(d.syncedAt)}
							{:else}<span class="muted">—</span>{/if}
							{#if d.autoSync}<small title="Syncs automatically every hour">auto</small>{/if}
						</td>
					</tr>
				{/each}
			</tbody>
		</table>
	{:else}
		<p class="muted">No databases yet</p>
	{/if}
</section>

<style>
	h1 {
		margin: 0;
		font-size: var(--text-l);
	}
	.card > header .button {
		gap: 0.375rem;
		color: var(--on-accent);
	}
	.button svg {
		flex: none;
		width: 0.9375rem;
		height: 0.9375rem;
		fill: none;
		stroke: currentColor;
		stroke-width: 2;
		stroke-linecap: round;
	}
	p {
		margin: 0;
	}
	/* As a database's list of games. */
	table {
		border-collapse: collapse;
		width: 100%;
	}
	th {
		text-align: left;
		font-size: var(--text-s);
		font-weight: 500;
		color: var(--fg-muted);
		padding: var(--space-2) var(--space-3);
	}
	td {
		height: 4rem;
		padding: var(--space-2) var(--space-3);
		white-space: nowrap;
	}
	.n {
		text-align: right;
	}
	tbody tr {
		position: relative;
	}
	td:first-child {
		border-radius: var(--radius-m) 0 0 var(--radius-m);
	}
	td:last-child {
		border-radius: 0 var(--radius-m) var(--radius-m) 0;
	}
	tbody tr:hover {
		background: var(--bg-raised);
	}
	.source {
		width: 1%;
	}
	.name {
		width: 50%;
		white-space: normal;
		overflow-wrap: anywhere;
	}
	.name a {
		color: var(--fg);
		font-weight: 600;
	}
	.name a:hover {
		text-decoration: none;
	}
	/* The whole row opens the database. */
	.name a::after {
		content: '';
		position: absolute;
		inset: 0;
	}
	small {
		display: block;
		font-size: var(--text-xs);
		color: var(--fg-muted);
	}
	@media (max-width: 640px) {
		/* What's in the rows lines up with the title. */
		table {
			width: calc(100% + 2 * var(--space-2));
			margin-inline: calc(-1 * var(--space-2));
		}
		th,
		td {
			padding-inline: var(--space-2);
		}
		td.n {
			font-size: var(--text-m);
		}
		.through {
			display: none;
		}
	}
</style>
