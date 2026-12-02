<script lang="ts">
	import type { Color, Move } from 'chessops/types';
	import type { Snippet } from 'svelte';
	import type { Shape } from '#lib/shapes.js';
	import { nodeAt, positionAt, type Path, type Tree } from '#lib/tree.js';
	import Board from './Board.svelte';
	import MoveTree from './MoveTree.svelte';

	/*
	 * The board with a panel beside it: tabs for the moves and the notes, the page's actions, and
	 * Back/Forward. Together they fill the window below whatever sits above them; the panel is as
	 * tall as the board and its tabs scroll on their own, keeping the selected move in view.
	 */

	type Tab = 'moves' | 'notes';

	interface Props {
		tree: Tree;
		/** The position on the board. */
		path: Path;
		onselect: (path: Path) => void;
		/** The deck's color: the board is seen from this side. */
		color: Color;
		/** The open tab. */
		tab?: Tab;
		/** Limits the moves listed, e.g. to those already played while practicing. */
		visible?: (path: Path) => boolean;
		/** The line Forward follows while the board is on part of it, e.g. the moves played so far. */
		follow?: Path;
		/** Shown in the move list while it's empty. */
		empty?: string;
		onmove?: (move: Move) => void;
		hint?: Move;
		shapes?: Shape[];
		onshapes?: (shapes: Shape[]) => void;
		/** A line under the board. */
		caption?: Snippet;
		/** The Notes tab. */
		notes: Snippet;
		/** What the page asks or offers, under the tabs. */
		actions?: Snippet;
	}

	let {
		tree,
		path,
		onselect,
		color,
		tab = $bindable('moves'),
		visible = () => true,
		follow,
		empty,
		onmove,
		hint,
		shapes,
		onshapes,
		caption,
		notes,
		actions
	}: Props = $props();

	const GUTTER = 16;
	const GAP = 16;
	/** Room under the board for the caption, and below the page. */
	const BELOW = 56;
	const PANEL_MIN = 320;
	const PANEL_MAX = 560;
	const STACKED = 760;

	let study: HTMLElement | undefined = $state();
	let list: HTMLElement | undefined = $state();
	let vw = $state(0);
	let vh = $state(0);
	/** Where the study starts on the page, to fit it below the heading and out to the window's edge. */
	let top = $state(0);
	let left = $state(0);

	$effect(() => {
		if (!study) return;
		const el = study;
		const measure = () => {
			const rect = el.getBoundingClientRect();
			top = rect.top + window.scrollY;
			left = rect.left + window.scrollX;
		};
		measure();
		const observer = new ResizeObserver(measure);
		observer.observe(document.body);
		return () => observer.disconnect();
	});

	const stacked = $derived(vw > 0 && vw < STACKED);
	const room = $derived(vw - left - GUTTER);
	// Whole pixels in multiples of 8 keep the squares crisp.
	const board = $derived(
		Math.floor(
			Math.max(256, stacked ? room : Math.min(vh - top - BELOW, room - GAP - PANEL_MIN)) / 8
		) * 8
	);
	const panel = $derived(Math.min(room - GAP - board, PANEL_MAX));
	const size = $derived(
		vw === 0
			? undefined
			: stacked
				? `--board-size: ${board}px`
				: `--board-size: ${board}px; --panel: ${panel}px; --width: ${board + GAP + panel}px`
	);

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
		void tab;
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

	const tabs: { id: Tab; label: string }[] = [
		{ id: 'moves', label: 'Moves' },
		{ id: 'notes', label: 'Notes' }
	];
</script>

<svelte:window {onkeydown} bind:innerWidth={vw} bind:innerHeight={vh} />

<div class="study" class:stacked class:wide={vw > 0 && !stacked} bind:this={study} style={size}>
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

	<div class="panel">
		<div class="tabs" role="tablist">
			{#each tabs as t (t.id)}
				<button
					role="tab"
					id="tab-{t.id}"
					aria-selected={tab === t.id}
					aria-controls="panel-{t.id}"
					onclick={() => (tab = t.id)}
				>
					{t.label}
				</button>
			{/each}
		</div>
		<div class="body" role="tabpanel" id="panel-{tab}" aria-labelledby="tab-{tab}">
			{#if tab === 'moves'}
				<div class="notation" bind:this={list}>
					<MoveTree {tree} current={path} {color} {onselect} {visible} comments={false} {empty} />
				</div>
			{:else}
				<div class="notes">{@render notes()}</div>
			{/if}
		</div>
		{#if actions}<div class="actions">{@render actions()}</div>{/if}
		<div class="steps">
			<button onclick={back} disabled={path.length === 0}>← Back</button>
			<button onclick={forward} disabled={!next}>Forward →</button>
		</div>
	</div>
</div>

<style>
	.study {
		/* Before the window is measured, and without JavaScript. */
		--board-size: clamp(18rem, 100svh - 20rem, 32rem);
		--panel: minmax(18rem, 28rem);
		display: grid;
		grid-template-columns: var(--board-size) var(--panel);
		gap: 16px;
		align-items: start;
	}
	/* Out past the page's column to the window's edge when there's room. */
	.wide {
		width: var(--width);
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
	.panel {
		display: flex;
		flex-direction: column;
		height: var(--board-size);
		border: 1px solid var(--rule);
		border-radius: var(--radius);
		background: var(--paper-raised);
		overflow: hidden;
	}
	.tabs {
		display: grid;
		grid-auto-flow: column;
		grid-auto-columns: 1fr;
		border-bottom: 1px solid var(--rule);
	}
	.tabs button {
		border: none;
		border-radius: 0;
		background: none;
		padding: var(--space-3) var(--space-2);
		color: var(--pencil);
		box-shadow: inset 0 -3px 0 transparent;
	}
	.tabs button:hover {
		color: var(--ink);
	}
	.tabs button[aria-selected='true'] {
		color: var(--ink);
		font-weight: 650;
		box-shadow: inset 0 -3px 0 var(--binding);
	}
	.body {
		flex: 1;
		min-height: 0;
		overflow-y: auto;
		overscroll-behavior: contain;
	}
	.notes {
		display: grid;
		gap: var(--space-3);
		align-content: start;
		padding: var(--space-3) var(--space-4);
	}
	.notes :global(p) {
		margin: 0;
	}
	.actions {
		display: grid;
		gap: var(--space-3);
		padding: var(--space-3) var(--space-4);
		border-top: 1px solid var(--rule);
	}
	.actions :global(p) {
		margin: 0;
	}
	.steps {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: var(--space-2);
		padding: var(--space-2);
		border-top: 1px solid var(--rule);
	}
	.stacked {
		grid-template-columns: minmax(0, 1fr);
	}
	.stacked .panel {
		height: auto;
	}
	.stacked .body {
		max-height: 18rem;
	}
	@media (max-width: 760px) {
		.study {
			--board-size: min(100%, 32rem);
			grid-template-columns: minmax(0, 1fr);
		}
		.panel {
			height: auto;
		}
	}
</style>
