<script lang="ts">
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
</script>

<h1>Engines</h1>

<p class="intro">
	Engines analyse positions while you build a deck, with an eval bar and their best lines. They run
	on the server, so they can use its full strength.
</p>

{#if data.engines.length > 0}
	<ul class="engines">
		{#each data.engines as e (e.id)}
			<li>
				<div class="name">{'name' in e ? e.name : e.id}</div>
				<div class="file muted">{e.id}</div>
				{#if 'error' in e}<p class="error">{e.error}</p>{/if}
			</li>
		{/each}
	</ul>
{:else}
	<p class="empty">The server has no engines yet.</p>
{/if}

<section aria-labelledby="add-engine">
	<h2 id="add-engine">Add an engine</h2>
	<p>
		Put a UCI engine for the server’s system in this folder, or a link to one, and reload this page:
	</p>
	<p><code class="path">{data.dir}</code></p>
	<p class="muted hint">
		For example, install Stockfish and link it in with
		<code>ln -s "$(which stockfish)" {data.dir}/stockfish</code>. In Docker, the folder is in the
		data volume; use a Linux build. Set <code>ENGINES_DIR</code> to use another folder.
	</p>
	<p class="muted hint">
		Each analysis uses {data.settings.threads} thread{data.settings.threads === 1 ? '' : 's'} and
		{data.settings.hash} MB of hash, searching to depth {data.settings.depth}. Change these with
		<code>ENGINE_THREADS</code>, <code>ENGINE_HASH</code> and <code>ENGINE_DEPTH</code>.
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
		padding: var(--space-4) 0;
		border-bottom: 1px solid var(--rule);
	}
	.name {
		font-size: var(--text-l);
		font-weight: 600;
	}
	.file {
		font-size: var(--text-s);
	}
	.engines p {
		margin: var(--space-1) 0 0;
	}
	section {
		max-width: var(--measure);
	}
	section p {
		margin: 0 0 var(--space-3);
	}
	code {
		font-size: 0.9em;
		overflow-wrap: anywhere;
	}
	.path {
		display: inline-block;
		padding: var(--space-1) var(--space-2);
		border: 1px solid var(--rule);
		border-radius: var(--radius);
		background: var(--paper-raised);
	}
	.hint {
		font-size: var(--text-s);
	}
</style>
