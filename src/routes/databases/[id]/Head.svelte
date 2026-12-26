<script lang="ts">
	import type { Snippet } from 'svelte';
	import { invalidateAll } from '$app/navigation';
	import type { SyncStatus } from './sync-status';

	/*
	 * The top of a database's page: what's given to switch views, and a button to sync now. How a
	 * sync is going is checked every second while it runs or waits for another database's.
	 */

	interface Props {
		id: string;
		status: SyncStatus;
		/** What goes on the left. */
		children: Snippet;
		/** More buttons beside Sync. */
		actions?: Snippet;
	}

	let { id, status = $bindable(), children, actions }: Props = $props();

	const busy = $derived(Boolean(status.running) || status.queued);
	let error = $state<string>();

	async function call(method: 'GET' | 'POST') {
		const res = await fetch(`/databases/${id}/sync`, { method });
		if (!res.ok) {
			error = `Something went wrong (${res.status}).`;
			return;
		}
		const was = busy;
		status = (await res.json()) as SyncStatus;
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
	{@render children()}
	<div class="actions">
		{#if error}<span class="error" role="alert">{error}</span>{/if}
		<button onclick={() => call('POST')} disabled={busy}>{busy ? 'Syncing…' : 'Sync'}</button>
		{@render actions?.()}
	</div>
</div>

<style>
	.head {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-3) var(--space-6);
		margin-bottom: var(--space-4);
	}
	.actions {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-2);
		font-size: var(--text-s);
	}
</style>
