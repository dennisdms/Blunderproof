<script lang="ts">
	import type { Color } from 'chessops/types';
	import type { MoveNode, Path, Tree } from '#lib/tree.js';

	interface Props {
		tree: Tree;
		current: Path;
		color: Color;
		onselect: (path: Path) => void;
	}

	let { tree, current, color, onselect }: Props = $props();

	const currentKey = $derived(current.join(','));
	const turnAt = (ply: number): Color => (ply % 2 === 0 ? 'white' : 'black');
</script>

{#snippet move(node: MoveNode, path: Path, ply: number, number: boolean, main: boolean)}
	{#if ply % 2 === 0}<span class="num">{ply / 2 + 1}.</span>
	{:else if number}<span class="num">{(ply + 1) / 2}...</span>{/if}
	<button
		type="button"
		class="move"
		class:current={path.join(',') === currentKey}
		class:variation={!main && turnAt(ply) === color}
		title={!main && turnAt(ply) === color ? 'Variation: kept, but not drilled' : undefined}
		onclick={() => onselect(path)}
	>
		{node.san}
	</button>
	{#if node.comment}<span class="comment">{node.comment}</span>{/if}
{/snippet}

{#snippet line(node: Tree | MoveNode, path: Path, ply: number, number: boolean)}
	{#if node.children.length > 0}
		{@const [main, ...variations] = node.children}
		{@render move(main, [...path, 0], ply, number, true)}
		{#each variations as v, j (v.san)}
			<div class="branch">
				{@render move(v, [...path, j + 1], ply, true, false)}
				{@render line(v, [...path, j + 1], ply + 1, Boolean(v.comment))}
			</div>
		{/each}
		{@render line(main, [...path, 0], ply + 1, variations.length > 0 || Boolean(main.comment))}
	{/if}
{/snippet}

<div class="tree">
	{#if tree.children.length === 0}
		<p class="empty">No moves yet. Play a move on the board to start.</p>
	{:else}
		{@render line(tree, [], 0, false)}
	{/if}
</div>

<style>
	.tree {
		line-height: 1.9;
	}
	.branch {
		margin-left: 1rem;
		padding-left: 0.5rem;
		border-left: 2px solid var(--line);
	}
	.num {
		color: var(--muted);
		margin-left: 0.25rem;
		font-variant-numeric: tabular-nums;
	}
	.move {
		font: inherit;
		background: none;
		border: none;
		padding: 0 0.25rem;
		border-radius: 4px;
		cursor: pointer;
		color: inherit;
	}
	.move:hover {
		background: var(--hover);
	}
	.move.current {
		background: var(--accent);
		color: var(--on-accent);
	}
	.move.variation:not(.current) {
		color: var(--muted);
		font-style: italic;
	}
	.comment {
		color: var(--muted);
		font-size: 0.9em;
		margin: 0 0.25rem;
	}
	.empty {
		color: var(--muted);
	}
</style>
