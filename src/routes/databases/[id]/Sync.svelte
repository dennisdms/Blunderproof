<script lang="ts">
	import { onMount } from 'svelte';
	import { invalidateAll } from '$app/navigation';
	import { formatMonth } from '#lib/games.js';

	/*
	 * Fetches a database's new games a month at a time, so it can say how far along it is.
	 * Opened right after the database is made, it imports the first games by itself.
	 */

	interface Props {
		id: string;
		/** Import up to this month as soon as the page opens, as `YYYY-MM`. */
		start?: string;
		onstarted?: () => void;
	}

	let { id, start, onstarted }: Props = $props();

	interface Progress {
		month?: string;
		done: number;
		total: number;
		imported: number;
		known: number;
	}
	let progress = $state<Progress>();
	let error = $state<string>();
	let finished = $state<string>();

	async function call<T>(url: string): Promise<T> {
		const res = await fetch(url, { method: 'POST' });
		if (!res.ok) {
			const body = (await res.json().catch(() => ({}))) as { message?: string };
			throw new Error(body.message ?? `Something went wrong (${res.status}).`);
		}
		return (await res.json()) as T;
	}

	export async function sync(until?: string) {
		if (progress) return;
		error = finished = undefined;
		const p: Progress = { done: 0, total: 0, imported: 0, known: 0 };
		progress = p;
		try {
			const query = until ? `?until=${until}` : '';
			const { months } = await call<{ months: string[] }>(`/databases/${id}/sync${query}`);
			p.total = months.length;
			for (const m of months) {
				progress = { ...p, month: m };
				const r = await call<{ imported: number; known: number }>(`/databases/${id}/months/${m}`);
				p.imported += r.imported;
				p.known += r.known;
				p.done++;
			}
			finished =
				months.length === 0
					? 'No games in those months.'
					: `${p.imported} new game${p.imported === 1 ? '' : 's'}` +
						(p.known ? `; ${p.known} already here.` : '.');
		} catch (e) {
			error = (e as Error).message;
		} finally {
			progress = undefined;
			await invalidateAll();
		}
	}

	onMount(() => {
		if (start) {
			onstarted?.();
			void sync(start);
		}
	});
</script>

<div class="sync">
	<button onclick={() => sync()} disabled={Boolean(progress)}>
		{progress ? 'Syncing…' : 'Sync'}
	</button>
	{#if progress}
		<span role="status" class="muted">
			{#if progress.month}
				{formatMonth(progress.month)} ({progress.done + 1} of {progress.total}){#if progress.imported},
					{progress.imported} new so far{/if}…
			{:else}
				Asking for the months to fetch…
			{/if}
		</span>
	{:else if finished}
		<span role="status" class="muted">{finished}</span>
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
