<script lang="ts">
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import { formatInterval } from '#lib/srs.js';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	const nextDue = (deck: (typeof data.decks)[number]) =>
		deck.due > 0
			? 'Now'
			: deck.nextDue
				? `In ${formatInterval(deck.nextDue.getTime() - Date.now())}`
				: '—';
</script>

<h1>Decks</h1>

{#if data.decks.length === 0}
	<p class="intro">
		A deck is one repertoire for one color, like “Black against 1.e4”. Create your first one below,
		then play its moves on the board.
	</p>
{:else}
	<table>
		<thead>
			<tr>
				<th scope="col">Deck</th>
				<th scope="col">Plays</th>
				<th scope="col" class="n">Due</th>
				<th scope="col" class="n">Unseen</th>
				<th scope="col" class="n">Learned</th>
				<th scope="col" class="n">Next due</th>
			</tr>
		</thead>
		<tbody>
			{#each data.decks as deck (deck.id)}
				<tr>
					<td><a href={resolve('/decks/[id]', { id: deck.id })}>{deck.name}</a></td>
					<td class="color">{deck.color}</td>
					<td class="n">{deck.due}</td>
					<td class="n">{deck.unseen}</td>
					<td class="n">{deck.learned}</td>
					<td class="n">{nextDue(deck)}</td>
				</tr>
			{/each}
		</tbody>
	</table>
{/if}

<section aria-labelledby="new-deck">
	<h2 id="new-deck">New deck</h2>
	<form method="POST" action="?/create" enctype="multipart/form-data" use:enhance>
		<div class="row">
			<input name="name" placeholder="e.g. Black against 1.e4" required aria-label="Deck name" />
			<fieldset>
				<legend>You play</legend>
				<label><input type="radio" name="color" value="white" checked /> White</label>
				<label><input type="radio" name="color" value="black" /> Black</label>
			</fieldset>
		</div>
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
			Created <a href={resolve('/decks/[id]', { id: form.created.id })}>{form.created.name}</a> from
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
</section>

<style>
	.intro {
		color: var(--pencil);
		font-style: italic;
	}
	table {
		border-collapse: collapse;
		width: 100%;
		max-width: 52rem;
	}
	th {
		text-align: left;
		font-weight: 400;
		font-size: var(--text-s);
		color: var(--pencil);
		padding: 0 var(--space-3) var(--space-2) 0;
		border-bottom: 1px solid var(--rule);
	}
	td {
		padding: var(--space-3) var(--space-3) var(--space-3) 0;
		border-bottom: 1px solid var(--rule);
		vertical-align: baseline;
	}
	td:first-child {
		font-size: var(--text-l);
		font-weight: 600;
	}
	td:first-child a {
		color: var(--ink);
		text-decoration-color: var(--rule);
	}
	td:first-child a:hover {
		text-decoration-color: var(--binding);
	}
	.color {
		text-transform: capitalize;
		color: var(--pencil);
	}
	.n {
		text-align: right;
		font-variant-numeric: tabular-nums;
	}
	section {
		max-width: 40rem;
	}
	form {
		display: grid;
		gap: var(--space-4);
	}
	.row {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-4) var(--space-6);
		align-items: center;
	}
	.row > input {
		flex: 1 1 16rem;
	}
	fieldset {
		border: none;
		margin: 0;
		padding: 0;
		display: flex;
		gap: var(--space-4);
		align-items: baseline;
	}
	legend {
		float: left;
		color: var(--pencil);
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
	@media (max-width: 560px) {
		th:nth-child(2),
		td:nth-child(2),
		th:nth-child(5),
		td:nth-child(5) {
			display: none;
		}
		td:first-child {
			font-size: var(--text-m);
		}
	}
</style>
