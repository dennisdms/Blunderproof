<script lang="ts">
	import { untrack } from 'svelte';
	import { enhance } from '$app/forms';
	import { invalidateAll } from '$app/navigation';
	import { resolve } from '$app/paths';
	import Back from '#lib/components/Back.svelte';
	import Study from '#lib/components/Study.svelte';
	import { DeckKeeper, type SaveResult, type TreeEdit } from '#lib/deck-keeper.js';
	import type { StudyTab, Tab } from '#lib/study.js';
	import San from '#lib/components/San.svelte';
	import type { Shape } from '#lib/shapes.js';
	import {
		addMove,
		deleteNode,
		nodeAt,
		pathAlong,
		positionAt,
		promote,
		sansAt,
		setComment,
		setShapes,
		type MoveNode,
		type Path,
		type Tree
	} from '#lib/tree.js';
	import type { Move } from 'chessops/types';
	import type { DeckStats } from '#lib/server/cards.js';
	import type { Deck } from '#lib/server/db/schema.js';
	import { formatInterval } from '#lib/srs.js';
	import { asLeft, leaveFor, leaving } from '#lib/trail.svelte.js';
	import type { EngineRef } from '#lib/study.js';
	import { getStatsListener } from '../live-stats.js';
	import type { PageProps } from './$types';

	interface Props {
		deck: Deck;
		stats: DeckStats;
		engines: EngineRef[];
		form: PageProps['form'];
	}
	let { deck, stats: loaded, engines, form }: Props = $props();
	const onstats = getStatsListener();

	// svelte-ignore state_referenced_locally
	let tree = $state.raw<Tree>(deck.tree);
	// svelte-ignore state_referenced_locally
	let stats = $state.raw(loaded);
	/** An edit couldn't be kept: what it was on is gone. */
	let dropped = $state(false);
	// svelte-ignore state_referenced_locally
	const keeper = new DeckKeeper({
		tree: deck.tree,
		version: deck.version,
		send,
		onchange: (next, lost) => {
			// Stay on the move that's selected, or as near to it as the deck still goes.
			path = pathAlong(next, sansAt(tree, valid));
			tree = next;
			dropped ||= lost;
		},
		onstatus: (s) => (status = s)
	});
	// Edits win over what the server sends until it has them. Older copies come too: links load
	// their page when pointed at, which may be before the last edits.
	$effect.pre(() => {
		const [next, version, nextStats] = [deck.tree, deck.version, loaded];
		untrack(() => {
			if (keeper.load(next, version)) stats = nextStats;
		});
	});
	let path = $state<Path>([]);
	let status = $state<'saved' | 'saving' | 'error'>('saved');
	let confirmDelete = $state(false);
	let renaming = $state(false);
	let tab = $state<Tab>('moves');
	const tabs: StudyTab[] = [
		{ id: 'notes', label: 'Notes', content: notes },
		{ id: 'moves', label: 'Moves' },
		{ id: 'analysis', label: 'Analysis' }
	];

	const valid = $derived.by(() => {
		try {
			nodeAt(tree, path);
			return path;
		} catch {
			return [];
		}
	});
	// Coming back to the deck is to the move you left, or as near to it as the deck still goes.
	// svelte-ignore state_referenced_locally
	asLeft(
		`deck:${deck.id}`,
		() => ({ sans: sansAt(tree, valid), tab }),
		(left) => {
			path = pathAlong(tree, left.sans);
			tab = left.tab;
		}
	);
	const position = $derived(positionAt(tree, valid));
	const node = $derived(nodeAt(tree, valid));
	const selected = $derived(valid.length > 0 ? (node as MoveNode) : undefined);
	const yourTurn = $derived(position.pos.turn === deck.color);
	const answer = $derived(yourTurn ? node.children[0]?.san : undefined);
	/** Moves to learn: the positions the deck has an answer for. */
	const total = $derived(stats.due + stats.unseen + stats.learned);
	const waiting = $derived(
		[stats.due > 0 && `${stats.due} due`, stats.newToday > 0 && `${stats.newToday} new`]
			.filter(Boolean)
			.join(', ')
	);
	const nothingDue = $derived.by(() => {
		const next = stats.nextDue && new Date(stats.nextDue).getTime() - Date.now();
		return [
			stats.unseen > 0 ? 'Nothing due; today’s new cards are done' : 'Nothing due',
			next && `next in ${formatInterval(next)}`
		]
			.filter(Boolean)
			.join(', ');
	});
	const toPlay = $derived(position.pos.turn === 'white' ? 'White' : 'Black');

	async function send(next: Tree, version: number): Promise<SaveResult | undefined> {
		try {
			const res = await fetch(`/decks/${deck.id}/tree`, {
				method: 'PUT',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ tree: next, version })
			});
			if (!res.ok && res.status !== 409) return undefined;
			const answer = (await res.json()) as { stats: DeckStats; version: number; tree: Tree };
			stats = answer.stats;
			onstats(deck.id, stats);
			return res.ok ? { version: answer.version } : { newer: answer };
		} catch {
			return undefined;
		}
	}

	/** Changes the selected move and saves the deck. */
	function change(edit: TreeEdit) {
		dropped = false;
		tree = keeper.edit(valid, edit);
	}

	function play(move: Move) {
		const played = addMove(tree, valid, move);
		if (nodeAt(played.tree, valid).children.length > node.children.length) {
			change((t, p) => addMove(t, p, move).tree);
		}
		path = played.path;
	}
</script>

<!-- An app connected over MCP, or another window, may have changed the deck meanwhile. -->
<svelte:window onfocus={() => void invalidateAll()} />

{#snippet head()}
	<div class="head">
		<Back href={resolve('/decks/(library)/[[id]]', {})} label="Decks" />
		<h2>{deck.name}</h2>
		<div class="meta">
			{#if total > 0}<span class="learned">{total - stats.unseen} of {total} learned</span>{/if}
			<span class="status" class:error={status === 'error' || dropped} role="status">
				{status === 'saving'
					? 'Saving…'
					: status === 'error'
						? 'Not saved. Check the connection and try again.'
						: dropped
							? 'That line is gone'
							: 'Saved'}
			</span>
		</div>
		{#if stats.due + stats.newToday > 0}
			<span class="due">{waiting}</span>
			<a class="button primary" href={resolve('/decks/[id]/practice', { id: deck.id })}>
				Practice
			</a>
		{/if}
	</div>
{/snippet}
{#snippet notes()}
	{#if selected}
		{#key valid.join(',')}
			<textarea
				rows="4"
				aria-label="Comment on {selected.san}"
				placeholder="Comment on {selected.san}"
				value={selected.comment ?? ''}
				onchange={(e) => {
					const text = e.currentTarget.value;
					change((t, p) => setComment(t, p, text));
				}}></textarea>
		{/key}
		<p class="muted hint">
			Right-click the board to draw an arrow or highlight a square; hold Shift, Alt or both for
			other colors.
			{#if selected.shapes?.length}
				<button class="link" onclick={() => change((t, p) => setShapes(t, p, []))}>
					Clear shapes
				</button>
			{/if}
		</p>
	{:else}
		<p class="muted">Select a move to write a note on it.</p>
	{/if}
{/snippet}

<Study
	top={head}
	{engines}
	{tree}
	path={valid}
	onselect={(p: Path) => (path = p)}
	color={deck.color}
	{tabs}
	bind:tab
	shapes={selected?.shapes}
	onshapes={selected ? (shapes: Shape[]) => change((t, p) => setShapes(t, p, shapes)) : undefined}
	onmove={play}
>
	{#snippet caption()}
		{#if yourTurn && answer}{toPlay} to play. Book move: <San san={answer} />.
		{:else if yourTurn}{toPlay} to play. No book move yet; play one on the board.
		{:else}{toPlay} to play. Add the replies you expect.{/if}
	{/snippet}

	{#snippet corner()}
		<span class="practice">
			{#if total === 0}
				<span class="muted">Practice opens once the deck has a move for you to play.</span>
			{:else}
				{#if stats.due + stats.newToday === 0}
					<span class="muted">{nothingDue}</span>
				{/if}
				<a href={resolve('/decks/[id]/lines', { id: deck.id })}>Play through lines</a>
			{/if}
		</span>
	{/snippet}

	{#snippet actions()}
		{#if selected}
			<div class="annotate">
				<span class="selected"><San san={selected.san} /></span>
				<button
					disabled={valid[valid.length - 1] === 0}
					onclick={() => {
						const to = promote(tree, valid).path;
						change((t, p) => promote(t, p).tree);
						path = to;
					}}
				>
					Make main line
				</button>
				<button
					class="danger"
					onclick={() => {
						const parent = valid.slice(0, -1);
						change(deleteNode);
						path = parent;
					}}
				>
					Delete from here
				</button>
				{#if node.children.length > 0}
					<a href="{resolve('/decks/[id]/lines', { id: deck.id })}?from={valid.join(',')}">
						Practice from here
					</a>
				{/if}
			</div>
		{/if}
	{/snippet}
</Study>

<div class="more">
	{#if form?.renameError}<p class="error" role="alert">{form.renameError}</p>{/if}
	<div class="tools">
		{#if renaming}
			<form
				method="POST"
				action="?/rename"
				class="rename"
				use:enhance={() =>
					({ result, update }) => {
						renaming = false;
						return result.type === 'redirect'
							? leaveFor(result.location)
							: update({ reset: false });
					}}
			>
				<input type="hidden" name="deck" value={deck.id} />
				<!-- svelte-ignore a11y_autofocus -->
				<input name="name" value={deck.name} aria-label="Deck name" required autofocus />
				<button class="primary">Save name</button>
				<button type="button" onclick={() => (renaming = false)}>Cancel</button>
			</form>
		{:else}
			<button onclick={() => (renaming = true)}>Rename</button>
		{/if}
		<form method="POST" action="?/delete" class="delete" use:enhance={leaving}>
			<input type="hidden" name="deck" value={deck.id} />
			{#if confirmDelete}
				<button class="danger">Delete deck permanently</button>
				<button type="button" onclick={() => (confirmDelete = false)}>Keep it</button>
			{:else}
				<button type="button" class="danger" onclick={() => (confirmDelete = true)}>Delete</button>
			{/if}
		</form>
	</div>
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
			<input type="hidden" name="deck" value={deck.id} />
			<label>
				New cards per day
				<input type="number" name="newPerDay" min="0" max="999" required value={deck.newPerDay} />
			</label>
			<button>Save</button>
		</form>
		{#if form?.settingsError}<p class="error" role="alert">{form.settingsError}</p>{/if}
	</details>

	<details>
		<summary>Import PGN into this deck</summary>
		<form method="POST" action="?/import" enctype="multipart/form-data" use:enhance>
			<input type="hidden" name="deck" value={deck.id} />
			<p class="muted hint">New moves are added as variations; existing moves and comments stay.</p>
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

<style>
	.head {
		display: flex;
		align-items: center;
		gap: var(--space-2) var(--space-3);
		width: 100%;
		container-type: inline-size;
	}
	h2 {
		min-width: 0;
		/* One line: a second would push the board down when "Saved" shows up beside it. */
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
		margin: 0;
		font-size: var(--text-l);
		letter-spacing: -0.01em;
		color: var(--fg);
	}
	.due {
		font-size: var(--text-s);
		font-weight: 600;
		color: var(--accent);
	}
	.rename {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2);
	}
	.rename input {
		flex: 1 1 14rem;
	}
	.meta {
		flex: 1;
		margin: 0;
		display: flex;
		gap: var(--space-4);
		align-items: baseline;
		font-size: var(--text-s);
		color: var(--fg-muted);
	}
	.status {
		margin-left: auto;
		font-size: var(--text-xs);
		color: var(--fg-faint);
	}
	.status.error {
		color: var(--danger);
	}
	.tools {
		display: flex;
		gap: var(--space-2);
	}
	.delete {
		display: flex;
		gap: var(--space-2);
	}
	.practice {
		display: flex;
		gap: var(--space-3);
		align-items: center;
	}
	.settings {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-3);
		align-items: center;
		margin-top: var(--space-2);
		font-size: var(--text-s);
	}
	.settings input {
		width: 5rem;
		margin-left: var(--space-2);
	}
	/* The deck's own tools, set apart under the board. */
	.more {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-4) var(--space-8);
		align-items: start;
		margin-top: var(--space-8);
	}
	.annotate {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2);
		align-items: center;
	}
	.selected {
		font-weight: 700;
		color: var(--accent);
		margin-right: var(--space-2);
	}
	textarea {
		width: 100%;
		resize: vertical;
	}
	details form {
		display: grid;
		gap: var(--space-2);
		margin-top: var(--space-2);
		max-width: var(--measure);
	}
	.hint {
		font-size: var(--text-xs);
		margin: 0;
	}
	/* Over a small board, as beside the list of decks, the name needs the room Practice leaves. */
	@container (max-width: 34rem) {
		.head:has(.due) .learned,
		.due {
			display: none;
		}
	}
	@media (max-width: 760px) {
		h2 {
			font-size: var(--text-m);
		}
		/* The deck's name needs the room: of how saving goes, only trouble shows. */
		.learned,
		.due,
		.status:not(.error) {
			display: none;
		}
		.head {
			align-items: center;
			gap: var(--space-3);
			min-width: 0;
		}
		.meta {
			gap: var(--space-3);
			white-space: nowrap;
		}
		.more {
			margin-top: var(--space-4);
			padding: var(--space-4) var(--space-3) 0;
		}
	}
</style>
