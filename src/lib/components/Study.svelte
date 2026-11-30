<script lang="ts">
	import type { Color, Move } from 'chessops/types';
	import type { Snippet } from 'svelte';
	import type { Shape } from '#lib/shapes.js';
	import { nodeAt, positionAt, type Path, type Tree } from '#lib/tree.js';
	import Board from './Board.svelte';
	import MoveTree from './MoveTree.svelte';

	/*
	 * The board with its move list to the right and Back/Forward under the list. The list is as
	 * tall as the board and scrolls on its own, keeping the selected move in view.
	 */

	interface Props {
		tree: Tree;
		/** The position on the board. */
		path: Path;
		onselect: (path: Path) => void;
		/** The deck's color: the board is seen from this side. */
		color: Color;
		/** Limits the moves listed, e.g. to those already played while practicing. */
		visible?: (path: Path) => boolean;
		/** The line Forward follows while the board is on part of it, e.g. the moves played so far. */
		follow?: Path;
		/** Shows comments inline in the move list. */
		comments?: boolean;
		/** Shown in the move list while it's empty. */
		empty?: string;
		onmove?: (move: Move) => void;
		hint?: Move;
		shapes?: Shape[];
		onshapes?: (shapes: Shape[]) => void;
		/** A line under the board. */
		caption?: Snippet;
	}

	let {
		tree,
		path,
		onselect,
		color,
		visible = () => true,
		follow,
		comments = true,
		empty,
		onmove,
		hint,
		shapes,
		onshapes,
		caption
	}: Props = $props();

	let list: HTMLElement | undefined = $state();

	const position = $derived(positionAt(tree, path));
	const isPrefix = (a: Path, b: Path) => a.length < b.length && a.every((v, i) => v === b[i]);

	const next = $derived.by((): Path | undefined => {
		if (follow && isPrefix(path, follow)) return follow.slice(0, path.length + 1);
		const i = nodeAt(tree, path).children.findIndex((_, i) => visible([...path, i]));
		return i === -1 ? undefined : [...path, i];
	});

	const back = () => path.length > 0 && onselect(path.slice(0, -1));
	const forward = () => next && onselect(next);

	// Keep the selected move in view as the list scrolls.
	$effect(() => {
		void path;
		list?.querySelector('.move.current')?.scrollIntoView({ block: 'nearest' });
	});

	function onkeydown(e: KeyboardEvent) {
		const target = e.target as HTMLElement | null;
		if (target?.closest('input, textarea, select, [contenteditable]')) return;
		if (e.metaKey || e.ctrlKey || e.altKey) return;
		if (e.key === 'ArrowLeft') back();
		else if (e.key === 'ArrowRight') forward();
		else if (e.key === 'Home') onselect([]);
		else return;
		e.preventDefault();
	}
</script>

<svelte:window {onkeydown} />

<div class="study">
	<figure class="board">
		<Board
			pos={position.pos}
			orientation={color}
			lastMove={position.lastMove}
			{hint}
			{shapes}
			{onshapes}
			{onmove}
		/>
		{#if caption}<figcaption>{@render caption()}</figcaption>{/if}
	</figure>

	<div class="notation">
		<div class="list" bind:this={list}>
			<MoveTree {tree} current={path} {color} {onselect} {visible} {comments} {empty} />
		</div>
		<div class="steps">
			<button onclick={back} disabled={path.length === 0}>← Back</button>
			<button onclick={forward} disabled={!next}>Forward →</button>
		</div>
	</div>
</div>

<style>
	.study {
		/* The whole board stays in view on short laptop screens. */
		--board-size: clamp(18rem, 100svh - 20rem, 32rem);
		display: grid;
		grid-template-columns: var(--board-size) minmax(12rem, 18rem);
		gap: var(--space-6);
		align-items: start;
	}
	figure {
		margin: 0;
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
	.notation {
		display: flex;
		flex-direction: column;
		height: var(--board-size);
		border: 1px solid var(--rule);
		border-radius: var(--radius);
		background: var(--paper-raised);
	}
	.list {
		flex: 1;
		overflow-y: auto;
		padding: var(--space-2) var(--space-3);
		overscroll-behavior: contain;
	}
	.steps {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: var(--space-2);
		padding: var(--space-2);
		border-top: 1px solid var(--rule);
	}
	@media (max-width: 760px) {
		.study {
			--board-size: min(100%, 32rem);
			grid-template-columns: minmax(0, 1fr);
		}
		.board {
			width: min(100%, 32rem);
		}
		.notation {
			height: auto;
			max-height: 16rem;
		}
	}
</style>
