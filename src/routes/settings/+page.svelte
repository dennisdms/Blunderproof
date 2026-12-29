<script lang="ts">
	import { enhance } from '$app/forms';
	import type { PageProps } from './$types';
	import Engines from './Engines.svelte';
	import Mcp from './Mcp.svelte';

	let { data, form }: PageProps = $props();
</script>

<svelte:head><title>Settings · Blunderproof</title></svelte:head>

<div>
	<h1>Settings</h1>

	<div class="cards">
		<section class="card" aria-labelledby="board">
			<header><h2 id="board">Board</h2></header>
			<form
				method="POST"
				action="?/theme"
				use:enhance={() =>
					({ update }) =>
						update({ reset: false })}
			>
				<label>
					<span>
						Coordinates
						<span class="muted">Ranks and files along the board’s edges</span>
					</span>
					<input
						class="switch"
						name="coordinates"
						type="checkbox"
						checked={data.coordinates}
						onchange={(e) => e.currentTarget.form?.requestSubmit()}
					/>
				</label>
				<noscript><button>Save</button></noscript>
			</form>
		</section>

		<section class="card" aria-labelledby="analysis">
			<header><h2 id="analysis">Game analysis</h2></header>
			<form
				method="POST"
				action="?/depth"
				use:enhance={() =>
					({ update }) =>
						update({ reset: false })}
			>
				<label>
					<span>
						Depth
						<span class="muted">
							How far the engine looks ahead in each position. Deeper is slower and surer.
						</span>
					</span>
					<input name="depth" type="number" min="8" max="40" value={data.depth} required />
				</label>
				<div class="save">
					{#if form?.depthError}<span class="error" role="alert">{form.depthError}</span>{/if}
					{#if form?.depthSaved}<span class="muted" role="status">Saved.</span>{/if}
					<button>Save</button>
				</div>
			</form>
		</section>
	</div>

	<Mcp {data} />

	<Engines {data} {form} />
</div>

<style>
	.cards {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(min(100%, 20rem), 1fr));
		gap: var(--space-4);
	}
	form {
		display: grid;
		gap: var(--space-3);
		font-size: var(--text-s);
	}
	label {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-4);
	}
	label .muted {
		display: block;
		font-size: var(--text-xs);
	}
	input[type='number'] {
		flex: none;
		width: 4.5rem;
	}
	.save {
		display: flex;
		align-items: center;
		justify-content: flex-end;
		gap: var(--space-3);
	}
</style>
