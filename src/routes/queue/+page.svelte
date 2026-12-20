<script lang="ts">
	import { enhance } from '$app/forms';
	import { invalidateAll } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { formatMonth } from '#lib/games.js';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const busy = $derived(data.analyses.length > 0 || Boolean(data.syncs.running));
	// Kept up to date while the server is working.
	$effect(() => {
		if (!busy) return;
		const timer = setInterval(() => void invalidateAll(), 1000);
		return () => clearInterval(timer);
	});

	const waiting = $derived(data.analyses.filter((a) => !a.running));
	const time = (at: Date) =>
		at.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
</script>

<svelte:head><title>Queue · Blunderproof</title></svelte:head>

<div class="page">
	<h1>Queue</h1>
	<p class="intro muted">What the server is syncing and analysing, in the order it’ll get to it.</p>

	<section aria-labelledby="syncs">
		<h2 id="syncs">Syncs</h2>
		<div class="panel">
			<ul>
				{#if data.syncs.running}
					{@const s = data.syncs.running}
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
				{#each data.syncs.waiting as s (s.id)}
					<li>
						<a href={resolve('/databases/[id]', { id: s.id })}>{s.name}</a>
						<span class="muted">Waiting to sync</span>
					</li>
				{/each}
				{#each data.syncs.automatic.filter((a) => a.id !== data.syncs.running?.id && !data.syncs.waiting.some((w) => w.id === a.id)) as s (s.id)}
					<li>
						<a href={resolve('/databases/[id]', { id: s.id })}>{s.name}</a>
						<span class="muted">
							{data.syncs.next ? `Syncs next at ${time(data.syncs.next)}` : 'Syncs every hour'}
						</span>
					</li>
				{:else}
					{#if !data.syncs.running && data.syncs.waiting.length === 0}
						<li class="muted">No databases sync automatically.</li>
					{/if}
				{/each}
			</ul>
		</div>
	</section>

	<section aria-labelledby="analyses">
		<div class="heading">
			<h2 id="analyses">Analyses</h2>
			{#if waiting.length > 0}
				<form method="POST" action="?/clear" use:enhance>
					<button class="link">Clear {waiting.length} waiting</button>
				</form>
			{/if}
		</div>
		<div class="panel">
			{#if data.analyses.length === 0}
				<p class="empty muted">Nothing to analyse.</p>
			{:else}
				<ol>
					{#each data.analyses as a (a.id)}
						<li class:running={a.running}>
							<span class="game">
								{#if a.databaseId}
									<a
										href={resolve('/databases/[id]/games/[game]', {
											id: a.databaseId,
											game: a.gameId
										})}
									>
										{a.white} – {a.black}
									</a>
								{:else}
									{a.white} – {a.black}
								{/if}
							</span>
							<span class="muted from">
								{a.databaseName ?? 'No database'} · {a.engineName} · {a.manual
									? 'by hand'
									: 'automatic'}
							</span>
							<span class="state">
								{#if a.running}
									Move {a.analysed} of {a.moves}
								{:else}
									<form method="POST" action="?/remove" use:enhance>
										<input type="hidden" name="id" value={a.id} />
										<button class="link" aria-label="Remove {a.white} – {a.black}">Remove</button>
									</form>
								{/if}
							</span>
						</li>
					{/each}
				</ol>
			{/if}
		</div>
	</section>
</div>

<style>
	.page {
		max-width: 48rem;
	}
	.intro {
		margin-top: 0;
	}
	section {
		margin-top: var(--space-6);
	}
	.heading {
		display: flex;
		align-items: baseline;
		justify-content: space-between;
		gap: var(--space-4);
	}
	.heading form {
		font-size: var(--text-s);
	}
	.panel {
		border: 1px solid var(--border);
		border-radius: var(--radius);
		background: var(--bg-panel);
	}
	ul,
	ol {
		list-style: none;
		margin: 0;
		padding: 0;
	}
	li {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		gap: var(--space-1) var(--space-4);
		padding: var(--space-3) var(--space-4);
		border-bottom: 1px solid var(--border);
		font-size: var(--text-s);
	}
	li:last-child {
		border-bottom: none;
	}
	li.running {
		box-shadow: inset 2px 0 0 var(--accent);
	}
	.game {
		font-weight: 600;
		font-size: var(--text-m);
	}
	.from {
		flex: 1;
	}
	.state {
		margin-left: auto;
		font-family: var(--mono);
		color: var(--fg-muted);
	}
	.empty {
		margin: 0;
		padding: var(--space-3) var(--space-4);
		font-size: var(--text-s);
	}
</style>
