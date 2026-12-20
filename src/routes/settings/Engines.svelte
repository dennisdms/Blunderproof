<script lang="ts">
	import { enhance } from '$app/forms';
	import { SvelteSet } from 'svelte/reactivity';
	import type { PageData, ActionData } from './$types';

	/*
	 * The engines the server can install, by family: install one, or delete one installed.
	 */

	let { data, form }: { data: PageData; form: ActionData } = $props();

	/** Presets this page is installing, while their downloads run. */
	const pending = new SvelteSet<string>();
	let confirming = $state<string>();

	const families = $derived(
		[...new Set(data.presets.map((p) => p.family))].map((family) => ({
			family,
			presets: data.presets.filter((p) => p.family === family)
		}))
	);

	const ABOUT: Record<string, string> = {
		Stockfish:
			'The strongest engine. It shows who’s better, and the best lines, in the eval bar and Analysis tab.',
		Maia: 'Plays like people at a rating. Instead of an evaluation, it shows the moves players at that level are likely to make here: the replies worth preparing for.'
	};

	const size = (bytes: number) =>
		bytes >= 1e6 ? `${Math.round(bytes / 1e6)} MB` : `${Math.max(1, Math.round(bytes / 1e3))} kB`;
</script>

<section aria-labelledby="engines">
	<h2 id="engines">Engines</h2>

	<p class="intro">
		Install engines to analyse positions while you build a deck. They download to the server, which
		runs {data.system}, and run there. Each analysis uses {data.settings.threads}
		thread{data.settings.threads === 1 ? '' : 's'}.
	</p>

	{#each families as { family, presets } (family)}
		<div class="family" aria-labelledby="family-{family}" role="group">
			<h3 id="family-{family}">{family}</h3>
			{#if ABOUT[family]}<p class="family-about">{ABOUT[family]}</p>{/if}
			<ul class="presets">
				{#each presets as p (p.id)}
					{@const busy = pending.has(p.id) || p.installing}
					<li aria-label={p.name}>
						<div class="text">
							<div class="name">{p.name}</div>
							<div class="about">{p.about}</div>
							{#if p.broken}<p class="error">It no longer runs: {p.broken}</p>{/if}
							{#if form?.id === p.id && form.error}<p class="error" role="alert">
									{form.error}
								</p>{/if}
							{#if form?.id === p.id && form.installed}<p role="status">Installed.</p>{/if}
						</div>
						<div class="act">
							{#if p.installed}
								<form method="POST" action="?/delete" class="delete" use:enhance>
									<input type="hidden" name="id" value={p.id} />
									<span class="done">Installed</span>
									{#if confirming === p.id}
										<button class="danger">Delete {p.name}</button>
										<button type="button" onclick={() => (confirming = undefined)}>Keep it</button>
									{:else}
										<button type="button" class="danger" onclick={() => (confirming = p.id)}>
											Delete
										</button>
									{/if}
								</form>
							{:else if p.unavailable}
								<span class="muted unavailable">{p.unavailable}</span>
							{:else}
								<form
									method="POST"
									action="?/install"
									use:enhance={() => {
										pending.add(p.id);
										return async ({ update }) => {
											await update();
											pending.delete(p.id);
										};
									}}
								>
									<input type="hidden" name="id" value={p.id} />
									<button disabled={busy}>
										{busy ? `Downloading ${size(p.size)}…` : `Install`}
									</button>
									{#if !busy}<span class="size muted">{size(p.size)}</span>{/if}
								</form>
							{/if}
						</div>
					</li>
				{/each}
			</ul>
		</div>
	{/each}
</section>

<style>
	h2 {
		margin-top: 0;
	}
	.family + .family {
		margin-top: var(--space-6);
	}
	h3 {
		margin: 0 0 var(--space-2);
		font-size: var(--text-m);
	}
	.intro {
		color: var(--fg-muted);
		font-size: var(--text-s);
	}
	.family-about {
		color: var(--fg-muted);
		font-size: var(--text-s);
		margin: 0 0 var(--space-3);
	}
	.presets {
		list-style: none;
		padding: 0;
		margin: 0;
		border: 1px solid var(--border);
		border-radius: var(--radius);
		background: var(--bg-panel);
	}
	.presets li {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2) var(--space-6);
		align-items: center;
		justify-content: space-between;
		padding: var(--space-3) var(--space-4);
	}
	.presets li + li {
		border-top: 1px solid var(--border);
	}
	.text {
		flex: 1 1 20rem;
		min-width: 0;
	}
	.text p {
		margin: var(--space-1) 0 0;
		font-size: var(--text-s);
	}
	.name {
		font-family: var(--mono);
		font-weight: 600;
	}
	.about {
		color: var(--fg-muted);
		font-size: var(--text-s);
	}
	.act form {
		display: flex;
		gap: var(--space-2);
		align-items: center;
	}
	.done {
		font-family: var(--mono);
		font-size: var(--text-xs);
		color: var(--yellow);
		margin-right: var(--space-2);
	}
	.size {
		font-family: var(--mono);
		font-size: var(--text-xs);
	}
	.unavailable {
		font-size: var(--text-s);
		max-width: 22rem;
		display: block;
	}
</style>
