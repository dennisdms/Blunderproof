<script lang="ts">
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import Back from '#lib/components/Back.svelte';
	import { leaving } from '#lib/trail.svelte.js';
	import type { PageProps } from './$types';

	let { form }: PageProps = $props();
</script>

<div>
	<div class="head">
		<Back href={resolve('/decks/(library)/[[id]]', {})} label="Decks" />
		<h2>New deck</h2>
	</div>
	<p class="intro muted">
		A deck is one repertoire for one color, like “Black against 1.e4”. Play its moves on the board,
		or import them from games.
	</p>

	<form class="panel" method="POST" enctype="multipart/form-data" use:enhance={leaving}>
		<label class="field">
			<span>Name</span>
			<input name="name" placeholder="e.g. Black against 1.e4" required aria-label="Deck name" />
		</label>
		<fieldset>
			<legend>You play</legend>
			<label><input type="radio" name="color" value="white" checked /> White</label>
			<label><input type="radio" name="color" value="black" /> Black</label>
		</fieldset>
		<details>
			<summary>Start from PGN</summary>
			<p class="muted hint">
				Paste games or a study export. Variations and comments are kept; games that can’t be read
				are listed and skipped.
			</p>
			<textarea
				name="pgn"
				rows="6"
				aria-label="PGN"
				placeholder="1. e4 c5 (1... e5 2. Nf3) 2. Nf3 d6 *"></textarea>
			<input type="file" name="file" accept=".pgn,text/plain" aria-label="PGN file" />
		</details>
		<div><button class="primary">Create deck</button></div>
	</form>

	{#if form?.error}<p class="error" role="alert">{form.error}</p>{/if}
	{#if form?.created}
		<p role="status">
			Created <a href={resolve('/decks/(library)/[[id]]', { id: form.created.id })}>
				{form.created.name}
			</a>
			from
			{form.created.games}
			game{form.created.games === 1 ? '' : 's'}.
		</p>
	{/if}
	{#if form?.errors?.length}
		<div class="error" role="alert">
			<p>Skipped:</p>
			<ul>
				{#each form.errors as e (e)}<li>{e}</li>{/each}
			</ul>
		</div>
	{/if}
</div>

<style>
	.head {
		display: flex;
		align-items: center;
		gap: var(--space-3);
		min-height: 3rem;
	}
	h2 {
		margin: 0;
		font-size: var(--text-l);
		color: var(--fg);
	}
	@media (max-width: 760px) {
		.head {
			margin-bottom: var(--space-2);
		}
	}
	.intro {
		margin-top: 0;
	}
	.panel {
		display: grid;
		gap: var(--space-4);
		padding: var(--space-4);
		border: 1px solid var(--border);
		border-radius: var(--radius-l);
		background: var(--bg-panel);
	}
	.field {
		display: grid;
		gap: var(--space-1);
		font-size: var(--text-s);
		color: var(--fg-muted);
	}
	.field input {
		color: var(--fg);
		font-size: var(--text-m);
	}
	fieldset {
		border: none;
		margin: 0;
		padding: 0;
		display: flex;
		gap: var(--space-4);
		align-items: baseline;
		font-size: var(--text-s);
	}
	legend {
		float: left;
		color: var(--fg-muted);
		margin-right: var(--space-1);
	}
	details {
		display: grid;
		gap: var(--space-2);
	}
	.hint {
		font-size: var(--text-s);
		margin: var(--space-2) 0;
	}
	ul {
		margin: 0;
		padding-left: var(--space-6);
	}
</style>
