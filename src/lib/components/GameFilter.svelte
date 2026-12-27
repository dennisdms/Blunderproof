<script lang="ts">
	import type { Snippet } from 'svelte';
	import { RESULTS, TIME_CLASSES, type GameFilter } from '#lib/game-filter.js';

	/** Narrows a list of games by time control and result, through the address; `children` add to it. */
	let { filter, label, children }: { filter: GameFilter; label: string; children?: Snippet } =
		$props();
</script>

<form method="GET" role="search" aria-label={label}>
	{@render children?.()}
	<select
		name="time"
		aria-label="Time control"
		value={filter.timeClass ?? ''}
		onchange={(e) => e.currentTarget.form?.requestSubmit()}
	>
		<option value="">Any time control</option>
		{#each TIME_CLASSES as t (t)}<option value={t}>{t[0].toUpperCase() + t.slice(1)}</option>{/each}
	</select>
	<select
		name="result"
		aria-label="Result"
		value={filter.result ?? ''}
		onchange={(e) => e.currentTarget.form?.requestSubmit()}
	>
		<option value="">Any result</option>
		{#each Object.entries(RESULTS) as [r, name] (r)}<option value={r}>{name}</option>{/each}
	</select>
	<noscript><button>Filter</button></noscript>
</form>

<style>
	form {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2);
		margin-bottom: var(--space-4);
		font-size: var(--text-s);
	}
</style>
