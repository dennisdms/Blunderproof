<script lang="ts">
	import { enhance } from '$app/forms';
	import type { PageProps } from './$types';
	import Engines from './Engines.svelte';

	let { data, form }: PageProps = $props();
</script>

<div class="page">
	<h1>Settings</h1>

	<section aria-labelledby="analysis">
		<h2 id="analysis">Game analysis</h2>
		<form
			class="panel depth"
			method="POST"
			action="?/depth"
			use:enhance={() =>
				({ update }) =>
					update({ reset: false })}
		>
			<label>
				Depth
				<input name="depth" type="number" min="8" max="40" value={data.depth} required />
			</label>
			<button>Save</button>
			<span class="muted">
				How deep the engine searches each position of a game. Deeper is slower and surer.
			</span>
		</form>
		{#if form?.depthError}<p class="error" role="alert">{form.depthError}</p>{/if}
		{#if form?.depthSaved}<p role="status">Saved.</p>{/if}
	</section>

	<section aria-labelledby="puzzles">
		<h2 id="puzzles">Puzzles</h2>
		<form
			class="panel depth"
			method="POST"
			action="?/puzzles"
			use:enhance={() =>
				({ update }) =>
					update({ reset: false })}
		>
			<label>
				New puzzles a day
				<input name="perDay" type="number" min="0" max="500" value={data.puzzlesPerDay} required />
			</label>
			<button>Save</button>
			<span class="muted">How many puzzles from your reviews are new each day.</span>
		</form>
		{#if form?.puzzlesError}<p class="error" role="alert">{form.puzzlesError}</p>{/if}
		{#if form?.puzzlesSaved}<p role="status">Saved.</p>{/if}
	</section>

	<Engines {data} {form} />
</div>

<style>
	.page {
		max-width: 52rem;
		display: grid;
		gap: var(--space-8);
	}
	h1 {
		margin-bottom: 0;
	}
	h2 {
		margin-top: 0;
	}
	.depth {
		max-width: 40rem;
	}
	.depth {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-3) var(--space-4);
		padding: var(--space-4);
	}
	.depth input {
		width: 5rem;
		margin-left: var(--space-2);
	}
	.depth .muted {
		font-size: var(--text-s);
		flex: 1 1 16rem;
	}
	.panel {
		border: 1px solid var(--border);
		border-radius: var(--radius);
		background: var(--bg-panel);
	}
</style>
