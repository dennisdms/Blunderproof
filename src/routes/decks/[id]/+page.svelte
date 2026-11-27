<script lang="ts">
	import { enhance } from '$app/forms';
	import Board from '#lib/components/Board.svelte';
	import MoveTree from '#lib/components/MoveTree.svelte';
	import {
		addMove,
		deleteNode,
		nodeAt,
		positionAt,
		promote,
		setComment,
		type MoveNode,
		type Path,
		type Tree
	} from '#lib/tree.js';
	import type { Move } from 'chessops/types';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	// Local edits win until the server sends a new tree (e.g. after an import).
	let tree = $derived<Tree>(data.deck.tree);
	let path = $state<Path>([]);
	let status = $state<'saved' | 'saving' | 'error'>('saved');
	let confirmDelete = $state(false);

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

	async function save(next: Tree) {
		tree = next;
		status = 'saving';
		const res = await fetch(`/decks/${data.deck.id}/tree`, {
			method: 'PUT',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify(next)
		});
		status = res.ok ? 'saved' : 'error';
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
	<form method="POST" action="?/rename" use:enhance class="rename">
		<input name="name" value={data.deck.name} aria-label="Deck name" required />
		<button>Rename</button>
	</form>
	<span class="muted cap">{data.deck.color}</span>
	<span class="muted status" class:error={status === 'error'}>
		{status === 'saving' ? 'Saving…' : status === 'error' ? 'Couldn’t save' : 'Saved'}
	</span>
	<form method="POST" action="?/delete" class="delete">
		{#if confirmDelete}
			<button class="danger">Delete deck permanently</button>
			<button type="button" onclick={() => (confirmDelete = false)}>Cancel</button>
		{:else}
			<button type="button" class="danger" onclick={() => (confirmDelete = true)}>Delete</button>
		{/if}
	</form>
</div>
{#if form?.renameError}<p class="error">{form.renameError}</p>{/if}

<div class="layout">
	<div class="board">
		<Board
			pos={position.pos}
			orientation={data.deck.color}
			lastMove={position.lastMove}
			onmove={play}
		/>
		<p class="hint">
			{#if yourTurn}
				{#if answer}Your move here: <strong>{answer}</strong>{:else}Your move here: none yet — play
					one{/if}
			{:else}Opponent to move — add the replies you expect{/if}
		</p>
	</div>

	<div class="side">
		<MoveTree {tree} current={valid} color={data.deck.color} onselect={(p: Path) => (path = p)} />

		{#if selected}
			<div class="actions">
				<strong>{selected.san}</strong>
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
			</div>
			{#key valid.join(',')}
				<textarea
					rows="2"
					placeholder="Comment on {selected.san}"
					value={selected.comment ?? ''}
					onchange={(e) => void save(setComment(tree, valid, e.currentTarget.value))}></textarea>
			{/key}
		{/if}

		<details>
			<summary>Import PGN into this deck</summary>
			<form method="POST" action="?/import" enctype="multipart/form-data" use:enhance>
				<textarea name="pgn" rows="5" placeholder="Paste PGN"></textarea>
				<input type="file" name="file" accept=".pgn,text/plain" aria-label="PGN file" />
				<button>Import</button>
			</form>
			{#if form?.imported}<p>Imported {form.imported} game{form.imported === 1 ? '' : 's'}.</p>{/if}
			{#if form?.importErrors?.length}
				<ul class="error">
					{#each form.importErrors as e (e)}<li>{e}</li>{/each}
				</ul>
			{/if}
		</details>
	</div>
</div>

<style>
	.head {
		display: flex;
		flex-wrap: wrap;
		gap: 1rem;
		align-items: center;
		margin-bottom: 1rem;
	}
	.rename {
		display: flex;
		gap: 0.5rem;
	}
	.rename input {
		font-size: 1.25rem;
		font-weight: 600;
	}
	.cap {
		text-transform: capitalize;
	}
	.status {
		font-size: 0.9rem;
	}
	.delete {
		margin-left: auto;
		display: flex;
		gap: 0.5rem;
	}
	.layout {
		display: grid;
		grid-template-columns: minmax(0, 520px) minmax(0, 1fr);
		gap: 1.5rem;
		align-items: start;
	}
	@media (max-width: 800px) {
		.layout {
			grid-template-columns: 1fr;
		}
	}
	.hint {
		margin: 0.5rem 0 0;
	}
	.side {
		display: grid;
		gap: 1rem;
		background: var(--surface);
		border: 1px solid var(--line);
		border-radius: 8px;
		padding: 1rem;
	}
	.actions {
		display: flex;
		gap: 0.5rem;
		align-items: center;
		flex-wrap: wrap;
	}
	details form {
		display: grid;
		gap: 0.5rem;
		margin-top: 0.5rem;
	}
	details form button {
		justify-self: start;
	}
	summary {
		cursor: pointer;
	}
</style>
