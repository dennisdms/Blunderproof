<script lang="ts">
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
</script>

<h1>Decks</h1>

{#if data.decks.length === 0}
	<p class="muted">No decks yet. Create one below.</p>
{:else}
	<table>
		<thead>
			<tr><th>Name</th><th>Color</th><th>Positions</th><th>Due</th><th>Unseen</th></tr>
		</thead>
		<tbody>
			{#each data.decks as deck (deck.id)}
				<tr>
					<td><a href={resolve('/decks/[id]', { id: deck.id })}>{deck.name}</a></td>
					<td class="cap">{deck.color}</td>
					<td>{deck.positions}</td>
					<td>{deck.due}</td>
					<td>{deck.unseen}</td>
				</tr>
			{/each}
		</tbody>
	</table>
{/if}

<h2>New deck</h2>
<form method="POST" action="?/create" enctype="multipart/form-data" use:enhance>
	<div class="row">
		<input name="name" placeholder="Name, e.g. Black vs 1.e4" required aria-label="Deck name" />
		<label><input type="radio" name="color" value="white" checked /> White</label>
		<label><input type="radio" name="color" value="black" /> Black</label>
	</div>
	<details>
		<summary>Start from PGN (optional)</summary>
		<textarea name="pgn" rows="6" placeholder="Paste PGN with variations and comments"></textarea>
		<input type="file" name="file" accept=".pgn,text/plain" aria-label="PGN file" />
	</details>
	<button class="primary">Create deck</button>
</form>

{#if form?.error}<p class="error">{form.error}</p>{/if}
{#if form?.created}
	<p>
		Created <a href={resolve('/decks/[id]', { id: form.created.id })}>{form.created.name}</a> from {form
			.created.games}
		game{form.created.games === 1 ? '' : 's'}.
	</p>
{/if}
{#if form?.errors?.length}
	<p class="error">Skipped:</p>
	<ul class="error">
		{#each form.errors as e (e)}<li>{e}</li>{/each}
	</ul>
{/if}

<style>
	table {
		border-collapse: collapse;
		width: 100%;
	}
	th,
	td {
		text-align: left;
		padding: 0.5rem 0.75rem;
		border-bottom: 1px solid var(--line);
	}
	th {
		color: var(--muted);
		font-weight: 500;
		font-size: 0.9rem;
	}
	td:nth-child(n + 3),
	th:nth-child(n + 3) {
		text-align: right;
		font-variant-numeric: tabular-nums;
	}
	.cap {
		text-transform: capitalize;
	}
	form {
		display: grid;
		gap: 0.75rem;
		max-width: 40rem;
	}
	.row {
		display: flex;
		flex-wrap: wrap;
		gap: 1rem;
		align-items: center;
	}
	.row input[name='name'] {
		flex: 1 1 16rem;
	}
	details {
		display: grid;
		gap: 0.5rem;
	}
	summary {
		cursor: pointer;
		margin-bottom: 0.5rem;
	}
	form > button {
		justify-self: start;
	}
</style>
