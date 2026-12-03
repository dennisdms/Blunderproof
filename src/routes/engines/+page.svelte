<script lang="ts">
	import { enhance } from '$app/forms';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	let uploading = $state(false);
	let confirming = $state<string>();

	// Which build to pick on Stockfish's download page for this server.
	const build = $derived.by(() => {
		const { system, cpu } = data.server;
		if (system === 'macos') return cpu === 'arm64' ? 'macOS Apple Silicon' : 'macOS x86-64';
		if (cpu === 'arm64') return 'Linux ARM (armv8)';
		return 'Linux x86-64 (AVX2, or a plain x86-64 one for a computer from before 2014)';
	});
</script>

<h1>Engines</h1>

<p class="intro">
	Engines analyse positions while you build a deck, with an eval bar and their best lines. They run
	on the server, so they can use its full strength.
</p>

{#if data.engines.length > 0}
	<ul class="engines">
		{#each data.engines as e (e.id)}
			<li class:added={form?.added?.id === e.id}>
				<div class="name">{'name' in e ? e.name : e.id}</div>
				{#if 'error' in e}<p class="error">This engine doesn’t start any more. {e.error}</p>{/if}
				{#if form?.added?.id === e.id}<p class="muted">Just added.</p>{/if}
				<form method="POST" action="?/delete" class="delete" use:enhance>
					<input type="hidden" name="id" value={e.id} />
					{#if confirming === e.id}
						<button class="danger">Delete {'name' in e ? e.name : e.id}</button>
						<button type="button" onclick={() => (confirming = undefined)}>Keep it</button>
					{:else}
						<button type="button" class="danger" onclick={() => (confirming = e.id)}>Delete</button>
					{/if}
				</form>
			</li>
		{/each}
	</ul>
{:else}
	<p class="empty">No engines yet.</p>
{/if}

<section aria-labelledby="add-engine">
	<h2 id="add-engine">Add an engine</h2>
	<ol class="steps">
		<li>
			Download Stockfish from <a href="https://stockfishchess.org/download/" rel="noreferrer">
				stockfishchess.org
			</a>. This server runs {data.server.label}, so choose the <strong>{build}</strong> build.
		</li>
		<li>Upload the file you downloaded here, as it is. There’s no need to unpack it.</li>
	</ol>
	<form
		method="POST"
		action="?/add"
		enctype="multipart/form-data"
		use:enhance={() => {
			uploading = true;
			return async ({ update }) => {
				await update();
				uploading = false;
			};
		}}
	>
		<input type="file" name="file" required aria-label="Engine file" disabled={uploading} />
		<div>
			<button class="primary" disabled={uploading}>
				{uploading ? 'Uploading and checking…' : 'Add engine'}
			</button>
		</div>
	</form>
	{#if form?.error}<p class="error" role="alert">{form.error}</p>{/if}
	{#if form?.added}<p role="status">Added {form.added.name}.</p>{/if}
	<p class="muted hint">
		Any UCI chess engine built for {data.server.label} works. Each analysis uses {data.settings
			.threads} thread{data.settings.threads === 1 ? '' : 's'} and {data.settings.hash} MB of hash, searching
		to depth {data.settings.depth}.
	</p>
</section>

<style>
	.intro,
	.empty {
		color: var(--pencil);
		max-width: var(--measure);
	}
	.empty {
		font-style: italic;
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
		align-items: center;
		padding: var(--space-4) 0;
		border-bottom: 1px solid var(--rule);
	}
	.engines li > :not(form) {
		grid-column: 1;
	}
	.engines p {
		margin: 0;
	}
	.name {
		font-size: var(--text-l);
		font-weight: 600;
	}
	.delete {
		grid-column: 2;
		grid-row: 1 / span 3;
		display: flex;
		gap: var(--space-2);
	}
	section {
		max-width: var(--measure);
	}
	.steps {
		padding-left: var(--space-6);
		display: grid;
		gap: var(--space-2);
	}
	form:not(.delete) {
		display: grid;
		gap: var(--space-3);
		margin-bottom: var(--space-3);
	}
	.hint {
		font-size: var(--text-s);
	}
</style>
