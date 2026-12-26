<script lang="ts">
	import { afterNavigate } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { formatMonth } from '#lib/games.js';
	import type { ServerQueue } from '#lib/server/queue.js';

	/*
	 * What the server is working on, what's waiting and what's scheduled, in a popover that a
	 * button with `popovertarget="jobs"` opens. Keeps `count`, the jobs running or waiting, fresh.
	 */

	let { count = $bindable() }: { count: number } = $props();

	let dialog: HTMLElement;
	let open = $state(false);
	let q = $state.raw<ServerQueue>();
	const waiting = $derived(q?.analyses.filter((a) => !a.running).length ?? 0);
	const scheduled = $derived(q?.syncs.next ? q.syncs.automatic : []);

	async function refresh() {
		try {
			const response = await fetch(resolve('/jobs'));
			if (!response.ok) return;
			q = (await response.json()) as ServerQueue;
			count = q.count;
		} catch {
			// The server can't be reached; the next try may.
		}
	}

	async function remove(url: string) {
		await fetch(url, { method: 'DELETE' }).catch(() => {});
		await refresh();
	}

	afterNavigate(() => {
		dialog.hidePopover();
		void refresh();
	});

	// Closely while there's something to follow, now and then otherwise.
	const every = $derived(open || count > 0 ? 1000 : 5000);
	$effect(() => {
		const timer = setInterval(() => {
			if (!document.hidden) void refresh();
		}, every);
		return () => clearInterval(timer);
	});

	const time = (at: string) =>
		new Date(at).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
</script>

<div
	class="jobs"
	id="jobs"
	popover
	role="dialog"
	aria-labelledby="jobs-title"
	bind:this={dialog}
	ontoggle={(e) => {
		open = e.newState === 'open';
		if (open) void refresh();
	}}
>
	{#if open}
		<div class="heading">
			<h2 id="jobs-title">Jobs</h2>
			{#if waiting > 0}
				<button class="link" onclick={() => remove(resolve('/jobs'))}>
					Clear {waiting} waiting
				</button>
			{/if}
		</div>
		{#if q}
			{#if q.count === 0}
				<p class="muted">Nothing running.</p>
			{:else}
				<ol>
					{#each q.engines as e (e.id)}
						<li class="running">
							<span class="name">{e.name}</span>
							<span class="detail">Installing</span>
						</li>
					{/each}
					{#if q.syncs.running}
						{@const s = q.syncs.running}
						<li class="running">
							<a class="name" href={resolve('/databases/[id]', { id: s.id })}>{s.name}</a>
							<span class="detail">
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
							<a class="name" href={resolve('/databases/[id]', { id: s.id })}>{s.name}</a>
							<span class="detail">Waiting to sync</span>
						</li>
					{/each}
					{#each q.analyses as a (a.id)}
						<li class:running={a.running}>
							{#if a.databaseId}
								<a
									class="name"
									href={resolve('/databases/[id]/games/[game]', {
										id: a.databaseId,
										game: a.gameId
									})}
								>
									{a.white} – {a.black}
								</a>
							{:else}
								<span class="name">{a.white} – {a.black}</span>
							{/if}
							<span class="state">
								{#if a.preparing}
									Preparing review: moment {a.preparing.done + 1} of {a.preparing.total}
								{:else if a.running}
									Move {a.analysed} of {a.moves}
								{:else}
									<button
										class="link"
										aria-label="Remove {a.white} – {a.black}"
										onclick={() => remove(resolve('/jobs/[id]', { id: String(a.id) }))}
									>
										Remove
									</button>
								{/if}
							</span>
							<span class="detail">
								{a.running ? 'Analysing' : 'Waiting'} · {a.databaseName ?? 'No database'} · {a.engineName}
								· {a.manual ? 'by hand' : 'automatic'}
							</span>
						</li>
					{/each}
				</ol>
			{/if}
			{#if scheduled.length > 0 && q.syncs.next}
				<h3>Scheduled</h3>
				<ul>
					{#each scheduled as d (d.id)}
						<li>
							<a class="name" href={resolve('/databases/[id]', { id: d.id })}>{d.name}</a>
							<span class="state">{time(q.syncs.next)}</span>
							<span class="detail">Automatic sync, every hour</span>
						</li>
					{/each}
				</ul>
			{/if}
		{/if}
	{/if}
</div>

<style>
	/* Beside the button in the sidebar, whose width the layout sets. */
	.jobs {
		inset: auto;
		bottom: var(--inset);
		left: calc(var(--inset) + var(--sidebar) + var(--space-2));
		margin: 0;
		width: min(26rem, 100vw - var(--sidebar) - 3 * var(--inset));
		max-height: min(36rem, 100svh - 2 * var(--inset));
		overflow-y: auto;
		padding: var(--space-4);
		border: 1px solid var(--border-strong);
		border-radius: var(--radius-l);
		background: var(--bg-panel);
		color: var(--fg);
		font-size: var(--text-s);
		box-shadow: 0 0.75rem 2rem rgb(0 0 0 / 0.3);
	}
	.heading {
		display: flex;
		align-items: baseline;
		justify-content: space-between;
		gap: var(--space-4);
	}
	h2 {
		margin: 0;
		font-size: var(--text-m);
		color: var(--fg);
	}
	h3 {
		margin: var(--space-4) 0 0;
		font-size: var(--text-s);
		color: var(--fg-muted);
	}
	p {
		margin: var(--space-2) 0 0;
	}
	ol,
	ul {
		list-style: none;
		margin: var(--space-2) 0 0;
		padding: 0;
	}
	li {
		display: grid;
		grid-template-columns: minmax(0, 1fr) auto;
		column-gap: var(--space-4);
		align-items: baseline;
		padding: var(--space-2) 0;
		border-top: 1px solid var(--border);
	}
	.name {
		overflow-wrap: anywhere;
		font-weight: 600;
		color: var(--fg);
	}
	.running .name {
		color: var(--accent);
	}
	.state {
		color: var(--fg-muted);
	}
	.detail {
		grid-column: 1 / -1;
		color: var(--fg-muted);
	}
	/* A phone: above the bar of tabs. */
	@media (max-width: 760px) {
		.jobs {
			right: var(--space-3);
			bottom: calc(5rem + env(safe-area-inset-bottom, 0px));
			left: var(--space-3);
			width: auto;
			max-height: calc(100svh - 7rem);
		}
	}
</style>
