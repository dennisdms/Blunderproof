<script lang="ts">
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';

	/*
	 * Analyses running and waiting, in the order the server will get to them. Each waiting one can
	 * be removed: the page has a `removeQueued` action taking its `id`.
	 */

	interface Item {
		id: number;
		running: boolean;
		analysed: number;
		moves: number;
		gameId: string;
		white: string;
		black: string;
		databaseId: string | null;
		databaseName: string | null;
		engineName: string;
		manual: boolean;
		/** While a review of the game is prepared. */
		preparing?: { done: number; total: number };
	}

	let { analyses }: { analyses: Item[] } = $props();
</script>

<ol class="queue">
	{#each analyses as a (a.id)}
		<li class:running={a.running}>
			<span class="game">
				{#if a.databaseId}
					<a href={resolve('/databases/[id]/games/[game]', { id: a.databaseId, game: a.gameId })}>
						{a.white} – {a.black}
					</a>
				{:else}
					{a.white} – {a.black}
				{/if}
			</span>
			<span class="muted from">
				{a.databaseName ?? 'No database'} · {a.engineName} · {a.manual ? 'by hand' : 'automatic'}
			</span>
			<span class="state">
				{#if a.preparing}
					Preparing review: moment {a.preparing.done + 1} of {a.preparing.total}
				{:else if a.running}
					Move {a.analysed} of {a.moves}
				{:else}
					<form method="POST" action="?/removeQueued" use:enhance>
						<input type="hidden" name="id" value={a.id} />
						<button class="link" aria-label="Remove {a.white} – {a.black}">Remove</button>
					</form>
				{/if}
			</span>
		</li>
	{/each}
</ol>

<style>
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
		display: flex;
		gap: var(--space-3);
		align-items: baseline;
		margin-left: auto;
		font-family: var(--mono);
		color: var(--fg-muted);
	}
</style>
