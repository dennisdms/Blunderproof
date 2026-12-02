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

	interface Ply {
		node: MoveNode;
		path: Path;
		main: boolean;
	}
	/** The main line, a move number per row; variations and comments break it up. */
	type Row =
		| { kind: 'moves'; number: number; white?: Ply; black?: Ply }
		| { kind: 'variations'; ply: number; path: Path; shown: { child: MoveNode; i: number }[] }
		| { kind: 'comment'; text: string };

	const rows = $derived.by(() => {
		const rows: Row[] = [];
		let row: Extract<Row, { kind: 'moves' }> | undefined;
		let node: Tree | MoveNode = tree;
		let path: Path = [];
		for (let ply = 0; ; ply++) {
			const shown = shownChildren(node, path);
			if (shown.length === 0) break;
			const [main, ...variations] = shown;
			const at: Ply = { node: main.child, path: [...path, main.i], main: main.i === 0 };
			if (ply % 2 === 0 || !row) {
				row = { kind: 'moves', number: Math.floor(ply / 2) + 1 };
				rows.push(row);
			}
			row[ply % 2 === 0 ? 'white' : 'black'] = at;
			if (variations.length > 0) {
				rows.push({ kind: 'variations', ply, path, shown: variations });
				row = undefined;
			}
			if (comments && main.child.comment) {
				rows.push({ kind: 'comment', text: main.child.comment });
				row = undefined;
			}
			node = main.child;
			path = at.path;
		}
		return rows;
	});

	const currentKey = $derived(current.join(','));
	const turnAt = (ply: number): Color => (ply % 2 === 0 ? 'white' : 'black');
</script>

<!--
	The main line as a table, a row per move number. Variations sit between the rows, set like a
	chess book: indented, in regular weight, comments in italic. Your own non-main moves are dimmed
	because they aren't drilled.
-->

{#snippet button(node: MoveNode, path: Path, ply: number, main: boolean)}
	<button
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
{/snippet}

{#snippet move(node: MoveNode, path: Path, ply: number, number: boolean, main: boolean)}
	<span class="ply">
		{#if ply % 2 === 0}<span class="num">{ply / 2 + 1}.</span>
		{:else if number}<span class="num">{(ply + 1) / 2}…</span>{/if}{@render button(
			node,
			path,
			ply,
			main
		)}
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
		{#each rows as row, r (r)}
			{#if row.kind === 'moves'}
				<div class="row" class:even={row.number % 2 === 0}>
					<span class="num">{row.number}.</span>
					{#each [row.white, row.black] as at, side (side)}
						<span class="cell">
							{#if at}{@render button(at.node, at.path, (row.number - 1) * 2 + side, at.main)}
							{:else if side === 0}<span class="gap">…</span>{/if}
						</span>
					{/each}
				</div>
			{:else if row.kind === 'variations'}
				<div class="variations">
					{#each row.shown as v (v.i)}
						<div class="variation">
							{@render move(v.child, [...row.path, v.i], row.ply, true, v.i === 0)}
							{@render line(
								v.child,
								[...row.path, v.i],
								row.ply + 1,
								comments && Boolean(v.child.comment)
							)}
						</div>
					{/each}
				</div>
			{:else}
				<p class="comment main">{row.text}</p>
			{/if}
		{/each}
	{/if}
</div>

<style>
	.moves {
		font-size: var(--text-m);
		line-height: 2;
	}
	.row {
		display: grid;
		grid-template-columns: 3em 6.5em 6.5em;
		align-items: center;
		padding: 0.1em var(--space-2);
		font-weight: 650;
	}
	.row.even {
		background: var(--binding-wash);
		background: color-mix(in srgb, var(--binding-wash) 55%, transparent);
	}
	.row .num {
		margin: 0;
	}
	.row .move {
		padding: 0 0.4em;
	}
	.gap {
		color: var(--pencil);
		font-weight: 400;
		padding: 0 0.4em;
	}
	.variations {
		padding: var(--space-1) var(--space-3) var(--space-1) var(--space-4);
		border-block: 1px solid var(--rule);
		background: var(--paper);
	}
	.variation {
		font-size: 0.94em;
		line-height: 1.85;
	}
	.variation .variation {
		margin-left: var(--space-4);
	}
	.comment.main {
		margin: 0;
		padding: var(--space-1) var(--space-3);
		line-height: 1.5;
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
		padding: var(--space-2) var(--space-3);
	}
</style>
