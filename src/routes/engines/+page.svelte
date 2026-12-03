<script lang="ts">
	import { enhance } from '$app/forms';
	import { probe } from '#lib/analysis.svelte.js';
	import { engineUrl } from '#lib/study.js';
	import { SvelteMap } from 'svelte/reactivity';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	/** Whether each engine starts in this browser: the name it gives, or what went wrong. */
	const checks = new SvelteMap<string, { name: string } | { error: string }>();
	let confirming = $state<string>();

	$effect(() => {
		for (const e of data.engines) {
			if (checks.has(e.id)) continue;
			void probe(engineUrl(e)).then((result) => checks.set(e.id, result));
		}
	});

	const size = (bytes: number) =>
		bytes >= 1e6 ? `${(bytes / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1e3))} kB`;
</script>

<h1>Engines</h1>

<p class="intro">
	Add a chess engine to see its evaluation and best lines while you build a deck. Engines run in
	your browser, so they need a build made for it: a UCI engine as a JavaScript worker, plus any
	<code>.wasm</code> or network file it loads.
</p>

{#if data.engines.length > 0}
	<ul class="engines">
		{#each data.engines as e (e.id)}
			{@const check = checks.get(e.id)}
			<li>
				<div class="name">{e.name}</div>
				<div class="check" role="status">
					{#if !check}<span class="muted">Starting…</span>
					{:else if 'name' in check}<span>Ready: {check.name}</span>
					{:else}<span class="error">{check.error}</span>{/if}
				</div>
				<div class="files muted">
					{#each e.files as f (f.name)}<span>{f.name} <small>{size(f.size)}</small></span>{/each}
				</div>
				<form method="POST" action="?/delete" class="delete" use:enhance>
					<input type="hidden" name="id" value={e.id} />
					{#if confirming === e.id}
						<button class="danger">Delete {e.name}</button>
						<button type="button" onclick={() => (confirming = undefined)}>Keep it</button>
					{:else}
						<button type="button" class="danger" onclick={() => (confirming = e.id)}>Delete</button>
					{/if}
				</form>
			</li>
		{/each}
	</ul>
{/if}

<section aria-labelledby="add-engine">
	<h2 id="add-engine">Add an engine</h2>
	<form method="POST" action="?/add" enctype="multipart/form-data" use:enhance>
		<label>
			Name
			<input name="name" placeholder="e.g. Stockfish 17" required />
		</label>
		<label>
			Files
			<input type="file" name="files" multiple required />
		</label>
		<p class="muted hint">
			For Stockfish, download a single-threaded build of stockfish.js (such as “lite single”) and
			choose both its <code>.js</code> and <code>.wasm</code> files.
		</p>
		<div><button class="primary">Add engine</button></div>
	</form>
	{#if form?.error}<p class="error" role="alert">{form.error}</p>{/if}
	{#if form?.added}<p role="status">Added {form.added}.</p>{/if}
</section>

<style>
	.intro {
		color: var(--pencil);
		max-width: var(--measure);
	}
	code {
		font-size: 0.9em;
	}
	.engines {
		list-style: none;
		padding: 0;
		margin: var(--space-6) 0 0;
		max-width: 52rem;
		border-top: 1px solid var(--rule);
	}
	.engines li {
		display: grid;
		grid-template-columns: 1fr auto;
		gap: var(--space-1) var(--space-6);
		padding: var(--space-4) 0;
		border-bottom: 1px solid var(--rule);
	}
	.name {
		font-size: var(--text-l);
		font-weight: 600;
	}
	.check {
		grid-column: 1;
	}
	.files {
		grid-column: 1;
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-1) var(--space-4);
		font-size: var(--text-s);
	}
	.delete {
		grid-column: 2;
		grid-row: 1 / span 3;
		align-self: center;
		display: flex;
		gap: var(--space-2);
	}
	section {
		max-width: 40rem;
	}
	form:not(.delete) {
		display: grid;
		gap: var(--space-4);
	}
	label {
		display: grid;
		gap: var(--space-1);
		color: var(--pencil);
	}
	.hint {
		font-size: var(--text-s);
		margin: 0;
	}
</style>
