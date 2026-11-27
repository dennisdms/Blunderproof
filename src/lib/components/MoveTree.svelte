<script lang="ts">
	import type { Color } from 'chessops/types';
	import type { MoveNode, Path, Tree } from '#lib/tree.js';
	import San from './San.svelte';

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

<!--
	Set like a chess book: the main line in bold, variations in regular weight and indented,
	comments in italic. Your own non-main moves are dimmed because they aren't drilled.
-->

{#snippet move(node: MoveNode, path: Path, ply: number, number: boolean, main: boolean)}
	<span class="ply">
		{#if ply % 2 === 0}<span class="num">{ply / 2 + 1}.</span>
		{:else if number}<span class="num">{(ply + 1) / 2}…</span>{/if}<button
			type="button"
			class="move"
			class:current={path.join(',') === currentKey}
			class:undrilled={!main && turnAt(ply) === color}
			data-san={node.san}
			aria-label={node.san}
			aria-current={path.join(',') === currentKey ? 'step' : undefined}
			title={!main && turnAt(ply) === color ? 'Alternative: kept, but not drilled' : undefined}
			onclick={() => onselect(path)}
		>
			<San san={node.san} />
		</button>
	</span>
	{#if node.comment}<span class="comment">{node.comment}</span>{/if}
{/snippet}

{#snippet line(node: Tree | MoveNode, path: Path, ply: number, number: boolean)}
	{#if node.children.length > 0}
		{@const [main, ...variations] = node.children}
		{@render move(main, [...path, 0], ply, number, true)}
		{#each variations as v, j (v.san)}
			<div class="variation">
				{@render move(v, [...path, j + 1], ply, true, false)}
				{@render line(v, [...path, j + 1], ply + 1, Boolean(v.comment))}
			</div>
		{/each}
		{@render line(main, [...path, 0], ply + 1, variations.length > 0 || Boolean(main.comment))}
	{/if}
{/snippet}

<div class="moves">
	{#if tree.children.length === 0}
		<p class="empty">No moves yet. Play the first move on the board.</p>
	{:else}
		<div class="mainline">{@render line(tree, [], 0, false)}</div>
	{/if}
</div>

<style>
	.moves {
		font-size: var(--text-m);
		line-height: 2;
		max-width: var(--measure);
	}
	.mainline {
		font-weight: 650;
	}
	.variation {
		font-weight: 400;
		font-size: 0.94em;
		margin: var(--space-1) 0 var(--space-1) var(--space-6);
		line-height: 1.85;
	}
	.ply {
		white-space: nowrap;
	}
	.num {
		color: var(--pencil);
		font-weight: 400;
		font-variant-numeric: tabular-nums;
		margin-left: 0.35em;
		margin-right: 0.15em;
	}
	.move {
		font: inherit;
		border: none;
		padding: 0 0.2em;
		border-radius: var(--radius);
		color: inherit;
	}
	.move:hover {
		background: var(--binding-wash);
	}
	.move.current {
		background: var(--binding);
		color: var(--on-binding);
	}
	.move.undrilled:not(.current) {
		color: var(--pencil);
	}
	.comment {
		font-style: italic;
		font-weight: 400;
		color: var(--pencil);
		margin: 0 0.3em;
	}
	.empty {
		color: var(--pencil);
		font-style: italic;
		margin: 0;
	}
</style>
