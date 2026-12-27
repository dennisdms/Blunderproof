<script lang="ts">
	import type { Snippet } from 'svelte';
	import { invalidateAll } from '$app/navigation';
	import type { SyncStatus } from './sync-status';

	/*
	 * The top of a database's page: what's given to switch views, and under it the filters, with a
	 * button to sync now on the right where there are actions. How a sync is going is checked every second while
	 * it runs or waits for another database's, whether or not the button is there.
	 */

	interface Props {
		id: string;
		status: SyncStatus;
		/** What switches views. */
		children: Snippet;
		/** What everything below keeps to. */
		filters: Snippet;
		/** More buttons beside Sync; without them, Sync isn't there either. */
		actions?: Snippet;
	}

	let { id, status = $bindable(), children, filters, actions }: Props = $props();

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
	<div class="controls">
		{@render filters()}
		{#if actions}
			<div class="actions">
				{#if error}<span class="error" role="alert">{error}</span>{/if}
				<button onclick={() => call('POST')} disabled={busy}>{busy ? 'Syncing…' : 'Sync'}</button>
				{@render actions()}
			</div>
		{/if}
	</div>
</div>

<style>
	.head {
		display: grid;
		justify-items: start;
		gap: var(--space-4);
		margin-bottom: var(--space-4);
	}
	.controls {
		justify-self: stretch;
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-2);
		font-size: var(--text-s);
	}
	.actions {
		display: flex;
		align-items: center;
		gap: var(--space-2);
		margin-left: auto;
	}
</style>
