<script lang="ts">
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import Board from '#lib/components/Board.svelte';
	import MoveTree from '#lib/components/MoveTree.svelte';
	import San from '#lib/components/San.svelte';
	import type { Shape } from '#lib/shapes.js';
	import {
		addMove,
		deleteNode,
		nodeAt,
		positionAt,
		promote,
		setComment,
		setShapes,
		type MoveNode,
		type Path,
		type Tree
	} from '#lib/tree.js';
	import type { Move } from 'chessops/types';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	// Local edits win until the server sends a new tree (e.g. after an import).
	let tree = $derived<Tree>(data.deck.tree);
	let stats = $derived(data.stats);
	let path = $state<Path>([]);
	let status = $state<'saved' | 'saving' | 'error'>('saved');
	let confirmDelete = $state(false);
	let renaming = $state(false);

	const valid = $derived.by(() => {
		try {
			nodeAt(tree, path);
			return path;
		} catch {
			return [];
		}
	});
	const position = $derived(positionAt(tree, valid));
	const node = $derived(nodeAt(tree, valid));
	const selected = $derived(valid.length > 0 ? (node as MoveNode) : undefined);
	const yourTurn = $derived(position.pos.turn === data.deck.color);
	const answer = $derived(yourTurn ? node.children[0]?.san : undefined);
	const toPlay = $derived(position.pos.turn === 'white' ? 'White' : 'Black');

	async function save(next: Tree) {
		tree = next;
		status = 'saving';
		const res = await fetch(`/decks/${data.deck.id}/tree`, {
			method: 'PUT',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify(next)
		});
		status = res.ok ? 'saved' : 'error';
		if (res.ok) ({ stats } = (await res.json()) as { stats: typeof data.stats });
	}

	function play(move: Move) {
		const result = addMove(tree, valid, move);
		path = result.path;
		if (result.tree !== tree) void save(result.tree);
	}

	function onkeydown(e: KeyboardEvent) {
		if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
		if (e.key === 'ArrowLeft' && valid.length > 0) path = valid.slice(0, -1);
		else if (e.key === 'ArrowRight' && node.children.length > 0) path = [...valid, 0];
		else if (e.key === 'Home') path = [];
		else return;
		e.preventDefault();
	}
</script>

<svelte:window {onkeydown} />

<div class="head">
	{#if renaming}
		<form
			method="POST"
			action="?/rename"
			class="rename"
			use:enhance={() =>
				({ update }) => {
					renaming = false;
					return update({ reset: false });
				}}
		>
			<!-- svelte-ignore a11y_autofocus -->
			<input name="name" value={data.deck.name} aria-label="Deck name" required autofocus />
			<button class="primary">Save name</button>
			<button type="button" onclick={() => (renaming = false)}>Cancel</button>
		</form>
	{:else}
		<h1>{data.deck.name}</h1>
	{/if}
	<p class="meta">
		<span>{data.deck.color === 'white' ? 'White' : 'Black'} repertoire</span>
		<span class="status" class:error={status === 'error'} role="status">
			{status === 'saving'
				? 'Saving…'
				: status === 'error'
					? 'Not saved. Check the connection and try again.'
					: 'Saved'}
		</span>
	</p>
	<div class="tools">
		{#if !renaming}<button onclick={() => (renaming = true)}>Rename</button>{/if}
		<form method="POST" action="?/delete" class="delete">
			{#if confirmDelete}
				<button class="danger">Delete deck permanently</button>
				<button type="button" onclick={() => (confirmDelete = false)}>Keep it</button>
			{:else}
				<button type="button" class="danger" onclick={() => (confirmDelete = true)}>Delete</button>
			{/if}
		</form>
	</div>
</div>
{#if form?.renameError}<p class="error" role="alert">{form.renameError}</p>{/if}

<div class="practice">
	{#if stats.due + stats.newToday > 0}
		<a class="button primary" href={resolve('/decks/[id]/practice', { id: data.deck.id })}>
			Practice
		</a>
		<span>
			{stats.due} due{#if stats.newToday > 0}, {stats.newToday} new{/if}
		</span>
	{:else if stats.due + stats.unseen + stats.learned > 0}
		<span class="muted">
			Nothing due{#if stats.unseen > 0}; today’s new cards are done{/if}.
		</span>
	{:else}
		<span class="muted">Practice opens once the deck has a move for you to play.</span>
	{/if}
	{#if stats.due + stats.unseen + stats.learned > 0}
		<a href={resolve('/decks/[id]/lines', { id: data.deck.id })}>Play through lines</a>
	{/if}
</div>

<div class="page">
	<figure class="diagram">
		<Board
			pos={position.pos}
			orientation={data.deck.color}
			lastMove={position.lastMove}
			shapes={selected?.shapes}
			onshapes={selected
				? (shapes: Shape[]) => void save(setShapes(tree, valid, shapes))
				: undefined}
			onmove={play}
		/>
		<figcaption>
			{#if yourTurn && answer}{toPlay} to play. Book move: <San san={answer} />.
			{:else if yourTurn}{toPlay} to play. No book move yet; play one on the board.
			{:else}{toPlay} to play. Add the replies you expect.{/if}
		</figcaption>
	</figure>

	<div class="text">
		<MoveTree {tree} current={valid} color={data.deck.color} onselect={(p: Path) => (path = p)} />

		{#if selected}
			<div class="annotate">
				<div class="actions">
					<span class="selected"><San san={selected.san} /></span>
					<button
						disabled={valid[valid.length - 1] === 0}
						onclick={() => {
							const result = promote(tree, valid);
							path = result.path;
							void save(result.tree);
						}}
					>
						Make main line
					</button>
					<button
						class="danger"
						onclick={() => {
							const parent = valid.slice(0, -1);
							void save(deleteNode(tree, valid));
							path = parent;
						}}
					>
						Delete from here
					</button>
					{#if node.children.length > 0}
						<a href="{resolve('/decks/[id]/lines', { id: data.deck.id })}?from={valid.join(',')}">
							Practice from here
						</a>
					{/if}
				</div>
				{#key valid.join(',')}
					<textarea
						rows="2"
						aria-label="Comment on {selected.san}"
						placeholder="Comment on this move"
						value={selected.comment ?? ''}
						onchange={(e) => void save(setComment(tree, valid, e.currentTarget.value))}></textarea>
				{/key}
				<p class="muted hint">
					Right-click the board to draw an arrow or highlight a square; hold Shift, Alt or both for
					other colors.
					{#if selected.shapes?.length}
						<button class="link" onclick={() => void save(setShapes(tree, valid, []))}>
							Clear shapes
						</button>
					{/if}
				</p>
			</div>
		{/if}

		<details>
			<summary>Practice settings</summary>
			<form
				method="POST"
				action="?/settings"
				class="settings"
				use:enhance={() =>
					({ update }) =>
						update({ reset: false })}
			>
				<label>
					New cards per day
					<input
						type="number"
						name="newPerDay"
						min="0"
						max="999"
						required
						value={data.deck.newPerDay}
					/>
				</label>
				<button>Save</button>
			</form>
			{#if form?.settingsError}<p class="error" role="alert">{form.settingsError}</p>{/if}
		</details>

		<details>
			<summary>Import PGN into this deck</summary>
			<form method="POST" action="?/import" enctype="multipart/form-data" use:enhance>
				<p class="muted hint">
					New moves are added as variations; existing moves and comments stay.
				</p>
				<textarea name="pgn" rows="5" aria-label="PGN to import" placeholder="1. e4 c5 2. Nf3 *"
				></textarea>
				<input type="file" name="file" accept=".pgn,text/plain" aria-label="PGN file" />
				<div><button>Import</button></div>
			</form>
			{#if form?.imported}<p role="status">
					Imported {form.imported} game{form.imported === 1 ? '' : 's'}.
				</p>{/if}
			{#if form?.importErrors?.length}
				<ul class="error" role="alert">
					{#each form.importErrors as e (e)}<li>{e}</li>{/each}
				</ul>
			{/if}
		</details>
	</div>
</div>

<style>
	.head {
		display: grid;
		grid-template-columns: 1fr auto;
		gap: 0 var(--space-6);
		align-items: baseline;
		margin-bottom: var(--space-8);
	}
	h1 {
		margin: 0;
	}
	.rename {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2);
	}
	.rename input {
		font-size: var(--text-xl);
		font-weight: 600;
		flex: 1 1 14rem;
	}
	.meta {
		grid-column: 1;
		margin: var(--space-1) 0 0;
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-4);
		color: var(--pencil);
	}
	.status {
		font-size: var(--text-s);
		align-self: center;
	}
	.tools {
		grid-column: 2;
		grid-row: 1;
		display: flex;
		gap: var(--space-2);
	}
	.delete {
		display: flex;
		gap: var(--space-2);
	}
	.practice {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2) var(--space-6);
		align-items: baseline;
		/* Holds its height so the board doesn't jump when the first card appears. */
		min-height: 2.25rem;
		margin: calc(-1 * var(--space-4)) 0 var(--space-8);
	}
	.settings {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-3);
		align-items: center;
		margin-top: var(--space-2);
	}
	.settings input {
		width: 5rem;
		margin-left: var(--space-2);
	}
	.page {
		display: grid;
		grid-template-columns: auto minmax(0, 1fr);
		gap: var(--space-12);
		align-items: start;
	}
	/* The whole board stays in view on short laptop screens. */
	.diagram {
		margin: 0;
		width: clamp(18rem, 100svh - 21rem, 32rem);
	}
	figcaption {
		margin-top: var(--space-3);
		font-style: italic;
		color: var(--pencil);
	}
	figcaption :global(.san) {
		font-style: normal;
		font-weight: 650;
		color: var(--ink);
	}
	.text {
		display: grid;
		gap: var(--space-8);
		align-content: start;
	}
	.annotate {
		display: grid;
		gap: var(--space-2);
		padding-top: var(--space-4);
		border-top: 1px solid var(--rule);
		max-width: var(--measure);
	}
	.actions {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2);
		align-items: center;
	}
	.selected {
		font-weight: 650;
		margin-right: var(--space-2);
	}
	details form {
		display: grid;
		gap: var(--space-2);
		margin-top: var(--space-2);
		max-width: var(--measure);
	}
	.hint {
		font-size: var(--text-s);
		margin: 0;
	}
	@media (max-width: 860px) {
		.page {
			grid-template-columns: minmax(0, 1fr);
			gap: var(--space-8);
		}
		.diagram {
			width: min(100%, 32rem);
		}
	}
	@media (max-width: 560px) {
		.head {
			grid-template-columns: 1fr;
		}
		.tools {
			grid-column: 1;
			grid-row: auto;
			margin-top: var(--space-3);
		}
	}
</style>
