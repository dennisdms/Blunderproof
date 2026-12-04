<script lang="ts">
	import { Chessground } from 'chessground';
	import type { Api } from 'chessground/api';
	import type { DrawBrushes, DrawShape } from 'chessground/draw';
	import type { Key } from 'chessground/types';
	import { tick, untrack } from 'svelte';
	import type { Chess } from 'chessops/chess';
	import { chessgroundDests } from 'chessops/compat';
	import { makeFen } from 'chessops/fen';
	import type { Color, Move } from 'chessops/types';
	import { makeSquare, parseSquare } from 'chessops/util';
	import { makeShape, parseShape, type Shape, type ShapeColor } from '#lib/shapes.js';
	import 'chessground/assets/chessground.base.css';
	import 'chessground/assets/chessground.cburnett.css';

	interface Props {
		pos: Chess;
		orientation?: Color;
		lastMove?: Move;
		/** A move to point out with an arrow, e.g. the book move after a miss. */
		hint?: Move;
		/** Arrows and highlighted squares to show. */
		shapes?: Shape[];
		/** Makes `shapes` editable: right-click to draw, with Shift/Alt for other colors. */
		onshapes?: (shapes: Shape[]) => void;
		onmove?: (move: Move) => void;
	}

	let {
		pos,
		orientation = 'white',
		lastMove,
		hint,
		shapes = [],
		onshapes,
		onmove
	}: Props = $props();

	let cg: Api | undefined;

	// Annotation colors from the Gruvbox palette; `book` is the orange hint arrow.
	const brush = (key: string, color: string) => ({ key, color, opacity: 0.85, lineWidth: 10 });
	const brushes = {
		green: brush('green', '#98971a'),
		red: brush('red', '#cc241d'),
		blue: brush('blue', '#458588'),
		yellow: brush('yellow', '#d79921'),
		book: { ...brush('book', '#d65d0e'), opacity: 0.9 }
	} as Partial<DrawBrushes> as DrawBrushes;

	const colors: string[] = ['green', 'red', 'yellow', 'blue'] satisfies ShapeColor[];

	const toDraw = (shape: Shape): DrawShape => {
		const { color, orig, dest } = parseShape(shape);
		return { orig: orig as Key, dest: dest as Key | undefined, brush: color };
	};
	const fromDraw = (shape: DrawShape): Shape =>
		makeShape({ color: shape.brush as ShapeColor, orig: shape.orig, dest: shape.dest });

	function config() {
		return {
			fen: makeFen(pos.toSetup()),
			orientation,
			turnColor: pos.turn,
			check: pos.isCheck(),
			premovable: { enabled: false },
			lastMove:
				lastMove && 'from' in lastMove
					? [makeSquare(lastMove.from), makeSquare(lastMove.to)]
					: undefined,
			movable: { free: false, color: onmove ? pos.turn : undefined, dests: chessgroundDests(pos) },
			drawable: {
				brushes,
				// While editing, the shapes are the user's drawing and survive clicks to move pieces.
				eraseOnClick: !onshapes,
				shapes: onshapes ? shapes.map(toDraw) : [],
				onChange: onshapes
					? (drawn: DrawShape[]) =>
							onshapes(drawn.filter((d) => colors.includes(d.brush ?? '')).map(fromDraw))
					: undefined,
				autoShapes: [
					...(onshapes ? [] : shapes.map(toDraw)),
					...(hint && 'from' in hint
						? [{ orig: makeSquare(hint.from), dest: makeSquare(hint.to), brush: 'book' }]
						: [])
				]
			}
		};
	}

	// Created once; prop changes go through the effect below instead of re-running this attachment.
	function board(el: HTMLElement) {
		cg = untrack(() =>
			Chessground(el, {
				...config(),
				movable: {
					...config().movable,
					events: {
						after: (orig: Key, dest: Key) => {
							const from = parseSquare(orig)!;
							const to = parseSquare(dest)!;
							const promotes = pos.board.get(from)?.role === 'pawn' && (to < 8 || to > 55);
							onmove?.({ from, to, promotion: promotes ? 'queen' : undefined });
							// If the move wasn't accepted, `pos` is unchanged: put the piece back.
							void tick().then(() => cg?.set(config()));
						}
					}
				}
			})
		);
		return () => cg?.destroy();
	}

	$effect(() => {
		cg?.set(config());
	});
</script>

<div class="board" {@attach board}></div>

<style>
	.board {
		width: 100%;
		aspect-ratio: 1;
	}

	/* A flat board in Gruvbox's light tones, drawn by chessground's own grid. */
	.board :global(cg-board) {
		background-color: var(--square-light);
		background-image: conic-gradient(
			var(--square-dark) 90deg,
			var(--square-light) 90deg 180deg,
			var(--square-dark) 180deg 270deg,
			var(--square-light) 270deg
		);
		background-size: 25% 25%;
		border-radius: var(--radius);
	}
	/* chessground fades drawings to 60%; the brushes set their own opacity instead. */
	.board :global(svg.cg-shapes) {
		opacity: 1;
	}
	.board :global(cg-board square.last-move) {
		background-color: rgb(250 189 47 / 0.4);
	}
	.board :global(cg-board square.selected) {
		background-color: rgb(214 93 14 / 0.45);
	}
	.board :global(cg-board square.move-dest) {
		background: radial-gradient(rgb(40 40 40 / 0.35) 20%, transparent 22%);
	}
	.board :global(cg-board square.oc.move-dest) {
		background: radial-gradient(transparent 0 78%, rgb(40 40 40 / 0.3) 80%);
	}
	.board :global(cg-board square.move-dest:hover) {
		background: rgb(214 93 14 / 0.3);
	}
	.board :global(cg-board square.check) {
		background: radial-gradient(ellipse at center, rgb(204 36 29 / 0.9) 0%, transparent 75%);
	}
	/* Coordinates sit inside the edge squares, in the opposite square's color. */
	.board :global(coords) {
		font-family: var(--mono);
		font-size: 0.625rem;
		font-weight: 600;
		opacity: 1;
	}
	.board :global(coords.files) {
		left: 0;
		bottom: 1px;
		height: auto;
		text-transform: none;
	}
	.board :global(coords.files coord) {
		text-align: right;
		padding-right: 0.35em;
	}
	.board :global(coords.ranks coord) {
		padding-left: 0.1em;
	}
	.board :global(coords coord:nth-child(odd)) {
		color: var(--square-light);
	}
	.board :global(coords coord:nth-child(even)) {
		color: var(--square-dark);
	}
	.board :global(.orientation-black coords coord:nth-child(odd)) {
		color: var(--square-dark);
	}
	.board :global(.orientation-black coords coord:nth-child(even)) {
		color: var(--square-light);
	}
</style>
