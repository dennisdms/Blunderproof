<script lang="ts">
	import type { Snippet } from 'svelte';
	import { invalidateAll } from '$app/navigation';
	import { formatMonth } from '#lib/games.js';
	import { formatAgo } from '#lib/srs.js';

	/*
	 * The top of a database's page: its name and when it was last synced, and a button to sync now.
	 * How a sync is going is checked every second while it runs or waits for another database's.
	 */

	interface Status {
		running?: { month?: string; done: number; total: number; imported: number };
		queued: boolean;
	}

	interface Props {
		database: {
			id: string;
			name: string;
			source: string;
			sourceName: string;
			syncedAt: Date | null;
		};
		sync: Status;
		/** More buttons beside Sync. */
		children?: Snippet;
	}

	let { database: d, sync, children }: Props = $props();

	let status = $derived<Status>(sync);
	const busy = $derived(Boolean(status.running) || status.queued);
	let error = $state<string>();

	async function call(method: 'GET' | 'POST') {
		const res = await fetch(`/databases/${d.id}/sync`, { method });
		if (!res.ok) {
			error = `Something went wrong (${res.status}).`;
			return;
		}
		const was = busy;
		status = (await res.json()) as Status;
		// Finished: show the games it brought in.
		if (was && !busy) await invalidateAll();
	}

	$effect(() => {
		if (!busy) return;
		const timer = setInterval(() => void call('GET'), 1000);
		return () => clearInterval(timer);
	});
</script>

<div class="head">
	<div>
		<h1>
			{#if d.source === 'chesscom'}
				<svg viewBox="0 0 24 24" role="img" aria-label="From {d.sourceName}">
					<title>From {d.sourceName}</title>
					<path
						d="M12 2a4.6 4.6 0 0 0-2.9 8.2L7 11.6V13h2.8c-.2 2.7-1.3 4.4-3.5 5.9-.8.6-1.3 1.4-1.3 2.300V22h14v-.8c0-.9-.5-1.7-1.3-2.3-2.2-1.5-3.3-3.2-3.5-5.900H17v-1.400l-2.1-1.400A4.6 4.6 0 0 0 12 2Z"
					/>
				</svg>
			{/if}
			{d.name}
		</h1>
		<p class="muted" role="status">
			{#if status.running?.month}
				Syncing {formatMonth(status.running.month)} ({status.running.done + 1} of {status.running
					.total}){#if status.running.imported}, {status.running.imported} new so far{/if}…
			{:else if status.running}
				Syncing…
			{:else if status.queued}
				Waiting for another database’s sync…
			{:else}
				{d.syncedAt ? `Synced ${formatAgo(d.syncedAt)}` : 'Not synced yet'}
			{/if}
		</p>
	</div>
	<div class="actions">
		{#if error}<span class="error" role="alert">{error}</span>{/if}
		<button onclick={() => call('POST')} disabled={busy}>{busy ? 'Syncing…' : 'Sync'}</button>
		{@render children?.()}
	</div>
</div>

<style>
	.head {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-3) var(--space-6);
		margin-bottom: var(--space-6);
	}
	h1 {
		display: flex;
		align-items: center;
		gap: var(--space-2);
		margin: 0;
	}
	h1 svg {
		flex: none;
		width: 1.5rem;
		height: 1.5rem;
		/* Chess.com's green. */
		fill: #81b64c;
	}
	p {
		margin: var(--space-1) 0 0;
		font-size: var(--text-s);
	}
	.actions {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-2);
		font-size: var(--text-s);
	}
</style>
