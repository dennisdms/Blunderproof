<script lang="ts">
	import { invalidateAll } from '$app/navigation';
	import { formatMonth } from '#lib/games.js';

	/*
	 * The database's sync on the server: a button to sync now, and how it's going, checked every
	 * second while it runs or waits for another database's sync.
	 */

	interface Status {
		running?: { month?: string; done: number; total: number; imported: number };
		queued: boolean;
		last?: { imported: number; known: number; months: number; error?: string };
	}

	interface Props {
		id: string;
		status: Status;
	}

	let { id, status: loaded }: Props = $props();

	let status = $derived<Status>(loaded);
	const busy = $derived(Boolean(status.running) || status.queued);
	let error = $state<string>();

	async function call(method: 'GET' | 'POST') {
		const res = await fetch(`/databases/${id}/sync`, { method });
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

	const result = (last: NonNullable<Status['last']>) =>
		last.months === 0
			? 'No new months to fetch.'
			: `${last.imported} new game${last.imported === 1 ? '' : 's'}` +
				(last.known ? `; ${last.known} already here.` : '.');
</script>

<div class="sync">
	<button onclick={() => call('POST')} disabled={busy}>{busy ? 'Syncing…' : 'Sync'}</button>
	{#if status.running}
		<span role="status" class="muted">
			{#if status.running.month}
				{formatMonth(status.running.month)} ({status.running.done + 1} of {status.running
					.total}){#if status.running.imported}, {status.running.imported} new so far{/if}…
			{:else}
				Asking for the months to fetch…
			{/if}
		</span>
	{:else if status.queued}
		<span role="status" class="muted">Waiting for another database’s sync…</span>
	{:else if status.last && !status.last.error}
		<span role="status" class="muted">{result(status.last)}</span>
	{/if}
	{#if error}<span class="error" role="alert">{error}</span>{/if}
</div>

<style>
	.sync {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		gap: var(--space-2) var(--space-3);
		font-size: var(--text-s);
	}
</style>
