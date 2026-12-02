<script lang="ts">
	import type { Color, Move } from 'chessops/types';
	import type { Snippet } from 'svelte';
	import type { Shape } from '#lib/shapes.js';
	import { nodeAt, positionAt, type Path, type Tree } from '#lib/tree.js';
	import Board from './Board.svelte';
	import MoveTree from './MoveTree.svelte';

	/*
	 * Laid out like a chess site's game view: the board as tall as the window allows, a bar above
	 * and below it, and a panel the full height beside it with tabs for the moves and the notes, the
	 * page's actions, and buttons to step through the moves.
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
		/** The bar above the board: what's being studied. */
		top?: Snippet;
		/** The bar below the board: whose move it is and the like. */
		caption?: Snippet;
		/** The right end of the bar below the board. */
		corner?: Snippet;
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
		top: topBar,
		caption,
		corner,
		notes,
		actions
	}: Props = $props();

	const GUTTER = 16;
	const GAP = 24;
	/** The bars above and below the board, and the room left below the page. */
	const BAR = 48;
	const BELOW = 8;
	const PANEL_MIN = 300;
	const PANEL_MAX = 440;
	const STACKED = 760;

	let study: HTMLElement | undefined = $state();
	let list: HTMLElement | undefined = $state();
	let vw = $state(0);
	let vh = $state(0);
	/** Where the study starts on the page, to fit it in the window below what's above it. */
	let top = $state(0);
	let left = $state(0);

	$effect(() => {
		if (!study) return;
		const el = study;
		const measure = () => {
			const rect = el.getBoundingClientRect();
			top = rect.top + window.scrollY;
			// Without the shift that centers it, which depends on this.
			left = rect.left + window.scrollX - (parseFloat(el.style.marginLeft) || 0);
		};
		measure();
		const observer = new ResizeObserver(measure);
		observer.observe(document.body);
		return () => observer.disconnect();
	});

	const stacked = $derived(vw > 0 && vw < STACKED);
	const room = $derived(vw - 2 * GUTTER);
	const crisp = (px: number) => Math.floor(px / 8) * 8;
	const board = $derived.by(() => {
		if (stacked) return crisp(Math.min(room, vw - left - GUTTER));
		const tall = vh - top - 2 * BAR - BELOW;
		const wide = room - GAP - Math.max(PANEL_MIN, Math.min(PANEL_MAX, tall * 0.55));
		return crisp(Math.max(256, Math.min(tall, wide)));
	});
	const panel = $derived(
		Math.max(PANEL_MIN, Math.min(PANEL_MAX, board * 0.55, room - GAP - board))
	);
	const width = $derived(board + GAP + panel);
	// Centered in the window, like the board on a chess site, but never left of the page's gutter.
	const shift = $derived(Math.max(GUTTER - left, (vw - width) / 2 - left));
	const size = $derived(
		vw === 0
			? undefined
			: stacked
				? `--board-size: ${board}px`
				: `--board-size: ${board}px; --panel: ${panel}px; width: ${width}px; margin-left: ${shift}px`
	);

	const position = $derived(positionAt(tree, path));
	const isPrefix = (a: Path, b: Path) => a.length < b.length && a.every((v, i) => v === b[i]);

	const nextOf = (p: Path): Path | undefined => {
		if (follow && isPrefix(p, follow)) return follow.slice(0, p.length + 1);
		const i = nodeAt(tree, p).children.findIndex((_, i) => visible([...p, i]));
		return i === -1 ? undefined : [...p, i];
	};
	const next = $derived(nextOf(path));

	const first = () => path.length > 0 && onselect([]);
	const back = () => path.length > 0 && onselect(path.slice(0, -1));
	const forward = () => next && onselect(next);
	function last() {
		let p = path;
		for (let n = nextOf(p); n; n = nextOf(p)) p = n;
		if (p !== path) onselect(p);
	}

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
		else if (e.key === 'Home' || e.key === 'ArrowUp') first();
		else if (e.key === 'End' || e.key === 'ArrowDown') last();
		else return;
		e.preventDefault();
	}

	const tabs: { id: Tab; label: string }[] = [
		{ id: 'moves', label: 'Moves' },
		{ id: 'notes', label: 'Notes' }
	];
</script>

<svelte:window {onkeydown} bind:innerWidth={vw} bind:innerHeight={vh} />

<div class="study" bind:this={study} style={size}>
	<div class="bar above">{@render topBar?.()}</div>
	<div class="board">
		<Board
			pos={position.pos}
			orientation={color}
			lastMove={position.lastMove}
			{hint}
			{shapes}
			{onshapes}
			{onmove}
		/>
	</div>
	<div class="bar below">
		{#if caption}<p class="caption">{@render caption()}</p>{/if}
		{#if corner}<div class="corner">{@render corner()}</div>{/if}
	</div>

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
			<button onclick={first} disabled={path.length === 0} aria-label="First move" title="Home">
				<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 5v14M18 5l-8 7 8 7" /></svg>
			</button>
			<button onclick={back} disabled={path.length === 0} aria-label="Back" title="←">
				<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7" /></svg>
			</button>
			<button onclick={forward} disabled={!next} aria-label="Forward" title="→">
				<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7" /></svg>
			</button>
			<button onclick={last} disabled={!next} aria-label="Last move" title="End">
				<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M18 5v14M6 5l8 7-8 7" /></svg>
			</button>
		</div>
	</div>
</div>

<style>
	.study {
		/* Before the window is measured, and without JavaScript. */
		--board-size: clamp(18rem, 100svh - 14rem, 32rem);
		--panel: minmax(18rem, 26rem);
		display: grid;
		grid-template-columns: var(--board-size) var(--panel);
		grid-template-rows: 48px var(--board-size) 48px;
		column-gap: 24px;
	}
	.bar {
		display: flex;
		align-items: center;
		gap: var(--space-4);
		min-width: 0;
	}
	.bar > :global(*) {
		margin: 0;
		white-space: nowrap;
	}
	.caption {
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.corner {
		margin-left: auto;
	}
	.caption {
		font-style: italic;
		color: var(--pencil);
	}
	.caption :global(.san) {
		font-style: normal;
		font-weight: 650;
		color: var(--ink);
	}
	.panel {
		grid-column: 2;
		grid-row: 1 / -1;
		display: flex;
		flex-direction: column;
		min-height: 0;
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
		padding: var(--space-4) var(--space-2);
		font-size: var(--text-l);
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
		padding: var(--space-4);
	}
	.notes :global(p) {
		margin: 0;
	}
	.actions {
		display: grid;
		gap: var(--space-3);
		padding: var(--space-4);
		border-top: 1px solid var(--rule);
	}
	.actions :global(p) {
		margin: 0;
	}
	.steps {
		display: grid;
		grid-template-columns: repeat(4, 1fr);
		gap: var(--space-2);
		padding: var(--space-3);
		border-top: 1px solid var(--rule);
		background: var(--paper);
	}
	.steps button {
		display: grid;
		place-items: center;
		padding: var(--space-2);
		height: 3rem;
	}
	.steps svg {
		width: 1.5rem;
		height: 1.5rem;
		fill: none;
		stroke: currentColor;
		stroke-width: 2.5;
		stroke-linecap: round;
		stroke-linejoin: round;
	}
	@media (max-width: 760px) {
		.study {
			--board-size: min(100%, 32rem);
			grid-template-columns: minmax(0, 1fr);
			grid-template-rows: auto auto auto;
		}
		.bar {
			min-height: 48px;
			flex-wrap: wrap;
		}
		.panel {
			grid-column: 1;
			grid-row: auto;
			margin-top: var(--space-4);
		}
		.body {
			max-height: 18rem;
		}
	}
</style>
