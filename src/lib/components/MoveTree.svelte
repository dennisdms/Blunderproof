<script lang="ts">
	import type { Color } from 'chessops/types';
	import type { MoveNode, Path, Tree } from '#lib/tree.js';
	import San from './San.svelte';

	interface Props {
		tree: Tree;
		current: Path;
		color: Color;
		onselect: (path: Path) => void;
		/** Limits the moves shown, e.g. to those already played while practicing. */
		visible?: (path: Path) => boolean;
		/** Shows comments inline after their moves. */
		comments?: boolean;
		/** Shown while there are no moves. */
		empty?: string;
	}

	let {
		tree,
		current,
		color,
		onselect,
		visible = () => true,
		comments = true,
		empty = 'No moves yet. Play the first move on the board.'
	}: Props = $props();

	/** Children that are shown, with their index in the tree; the first one is drawn as the main line. */
	const shownChildren = (node: Tree | MoveNode, path: Path) =>
		node.children.flatMap((child, i) => (visible([...path, i]) ? [{ child, i }] : []));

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
			class:noted={!comments && Boolean(node.comment || node.shapes?.length)}
			data-san={node.san}
			aria-label={node.san}
			aria-current={path.join(',') === currentKey ? 'step' : undefined}
			title={!main && turnAt(ply) === color ? 'Alternative: kept, but not drilled' : undefined}
			onclick={() => onselect(path)}
		>
			<San san={node.san} />
		</button>
	</span>
	{#if comments && node.comment}<span class="comment">{node.comment}</span>{/if}
{/snippet}

{#snippet line(node: Tree | MoveNode, path: Path, ply: number, number: boolean)}
	{@const shown = shownChildren(node, path)}
	{#if shown.length > 0}
		{@const [main, ...variations] = shown}
		{@const hasComment = (n: MoveNode) => comments && Boolean(n.comment)}
		{@render move(main.child, [...path, main.i], ply, number, main.i === 0)}
		{#each variations as v (v.i)}
			<div class="variation">
				{@render move(v.child, [...path, v.i], ply, true, v.i === 0)}
				{@render line(v.child, [...path, v.i], ply + 1, hasComment(v.child))}
			</div>
		{/each}
		{@render line(
			main.child,
			[...path, main.i],
			ply + 1,
			variations.length > 0 || hasComment(main.child)
		)}
	{/if}
{/snippet}

<div class="moves">
	{#if shownChildren(tree, []).length === 0}
		{#if empty}<p class="empty">{empty}</p>{/if}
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
	/* A small dot marks moves with a note when notes aren't shown inline. */
	.move.noted::after {
		content: '';
		display: inline-block;
		width: 0.3em;
		height: 0.3em;
		margin-left: 0.15em;
		border-radius: 50%;
		background: currentColor;
		opacity: 0.55;
		vertical-align: super;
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
