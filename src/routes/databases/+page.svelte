<script lang="ts">
	import { enhance } from '$app/forms';
	import { invalidateAll } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { formatMonth } from '#lib/games.js';
	import { formatAgo } from '#lib/srs.js';
	import type { PageProps } from './$types';
	import AnalysisQueue from './AnalysisQueue.svelte';

	let { data }: PageProps = $props();

	const q = $derived(data.queue);
	const jobs = $derived(q.analyses.length + (q.syncs.running ? 1 : 0) + q.syncs.waiting.length);
	const busy = $derived(jobs > 0);
	// Kept up to date while the server is working.
	$effect(() => {
		if (!busy) return;
		const timer = setInterval(() => void invalidateAll(), 1000);
		return () => clearInterval(timer);
	});
	const waiting = $derived(q.analyses.filter((a) => !a.running).length);
	const time = (at: Date) =>
		at.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
</script>

<div class="page">
	<div class="title">
		<h1>Databases</h1>
		<button class="link open" popovertarget="queue">
			Queue{#if jobs > 0}<span class="jobs">{jobs}</span>{/if}
		</button>
	</div>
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

	<!-- What the server is working on: a detail, so it only shows when asked for. -->
	<div class="queue" id="queue" popover role="dialog" aria-labelledby="queue-title">
		<div class="heading">
			<h2 id="queue-title">Queue</h2>
			{#if waiting > 0}
				<form method="POST" action="?/clearQueued" use:enhance>
					<button class="link">Clear {waiting} waiting</button>
				</form>
			{/if}
		</div>
		{#if !busy}
			<p class="idle muted">
				Nothing running{#if q.syncs.automatic.length > 0 && q.syncs.next}
					· next sync {time(q.syncs.next)}{/if}.
			</p>
		{:else}
			<div class="panel">
				{#if q.syncs.running || q.syncs.waiting.length > 0}
					<ul class="syncs">
						{#if q.syncs.running}
							{@const s = q.syncs.running}
							<li class="running">
								<a href={resolve('/databases/[id]', { id: s.id })}>{s.name}</a>
								<span class="muted">
									{#if s.month}
										Syncing {formatMonth(s.month)} ({s.done + 1} of {s.total}){#if s.imported},
											{s.imported} new so far{/if}
									{:else}
										Asking for the months to fetch
									{/if}
								</span>
							</li>
						{/if}
						{#each q.syncs.waiting as s (s.id)}
							<li>
								<a href={resolve('/databases/[id]', { id: s.id })}>{s.name}</a>
								<span class="muted">Waiting to sync</span>
							</li>
						{/each}
					</ul>
				{/if}
				<AnalysisQueue analyses={q.analyses} />
			</div>
			{#if q.syncs.automatic.length > 0 && q.syncs.next}
				<p class="idle muted">Next automatic sync {time(q.syncs.next)}.</p>
			{/if}
		{/if}
	</div>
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
	.source {
		font-size: var(--text-s);
		color: var(--fg-muted);
	}
	.stats {
		margin-top: auto;
		display: flex;
		justify-content: space-between;
		gap: var(--space-2);
		font-family: var(--mono);
		font-size: var(--text-xs);
		color: var(--fg-faint);
	}
	.synced {
		display: flex;
		justify-content: space-between;
		gap: var(--space-2);
		font-family: var(--mono);
		font-size: var(--text-xs);
		color: var(--fg-faint);
	}
	.failed {
		color: var(--danger);
	}
	.auto {
		margin-left: auto;
	}
	.title {
		display: flex;
		align-items: baseline;
		justify-content: space-between;
		gap: var(--space-4);
	}
	.open {
		color: var(--fg-muted);
		font-size: var(--text-s);
	}
	.jobs {
		margin-left: var(--space-2);
		font-family: var(--mono);
		font-size: var(--text-xs);
		color: var(--fg-faint);
	}
	.queue {
		width: min(44rem, 100vw - 2 * var(--space-4));
		max-height: 80svh;
		overflow-y: auto;
		padding: var(--space-4);
		border: 1px solid var(--border-strong);
		border-radius: var(--radius);
		background: var(--bg);
		color: var(--fg);
	}
	.queue::backdrop {
		background: rgb(0 0 0 / 0.5);
	}
	.queue h2 {
		margin-top: 0;
	}
	.heading {
		display: flex;
		align-items: baseline;
		justify-content: space-between;
		gap: var(--space-4);
		font-size: var(--text-s);
	}
	.idle {
		margin: 0;
		font-size: var(--text-s);
	}
	.panel {
		border: 1px solid var(--border);
		border-radius: var(--radius);
		background: var(--bg-panel);
		margin-bottom: var(--space-2);
	}
	.syncs {
		list-style: none;
		margin: 0;
		padding: 0;
		border-bottom: 1px solid var(--border);
	}
	.syncs li {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-1) var(--space-4);
		padding: var(--space-3) var(--space-4);
		font-size: var(--text-s);
	}
	.syncs li.running {
		box-shadow: inset 2px 0 0 var(--accent);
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
