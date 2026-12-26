<script lang="ts">
	import { invalidateAll } from '$app/navigation';
	import { resolve } from '$app/paths';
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

<div class="page">
	<h1>Databases</h1>
	<p class="intro muted">
		A database is a collection of games to review, like one Chess.com player’s: yours, a student’s,
		or an opponent’s.
	</p>

	<ul class="grid">
		{#each data.databases as d (d.id)}
			<li>
				<a class="card" href={resolve('/databases/[id]', { id: d.id })}>
					<span class="name">{d.name}</span>
					<span class="source">{d.sourceName} · {d.username}</span>
					<span class="stats">
						<span>{d.games} game{d.games === 1 ? '' : 's'}</span>
						<span>
							{d.syncedThrough ? `through ${formatMonth(d.syncedThrough)}` : 'not synced'}
						</span>
					</span>
					<span class="synced">
						{#if d.syncError}<span class="failed">sync failed</span>
						{:else if d.syncedAt}<span>synced {formatAgo(d.syncedAt)}</span>{/if}
						{#if d.autoSync}<span class="auto" title="Syncs automatically every hour">
								auto
							</span>{/if}
					</span>
				</a>
			</li>
		{/each}
		<li>
			<a class="card new" href={resolve('/databases/new')}>
				<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>
				<span>New database</span>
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
		border-radius: var(--radius-l);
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
	.source {
		font-size: var(--text-s);
		color: var(--fg-muted);
	}
	.stats {
		margin-top: auto;
		display: flex;
		justify-content: space-between;
		gap: var(--space-2);
		font-size: var(--text-xs);
		color: var(--fg-faint);
	}
	.synced {
		display: flex;
		justify-content: space-between;
		gap: var(--space-2);
		font-size: var(--text-xs);
		color: var(--fg-faint);
	}
	.failed {
		color: var(--danger);
	}
	.auto {
		margin-left: auto;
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
