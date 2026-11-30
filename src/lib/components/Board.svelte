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

	// Annotation colors in tones that sit on the wood; `book` is the amber hint arrow.
	const brush = (key: string, color: string) => ({ key, color, opacity: 0.85, lineWidth: 10 });
	const brushes = {
		green: brush('green', '#4f7f2a'),
		red: brush('red', '#b23a2c'),
		blue: brush('blue', '#2f5f8f'),
		yellow: brush('yellow', '#e0a12a'),
		book: { ...brush('book', '#d98c1e'), opacity: 0.9 }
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

	/* Wooden board: maple and walnut with crossed grain (static/board/wood.svg). */
	.board :global(cg-board) {
		background-color: var(--square-light);
		background-image: url('/board/wood.svg');
		background-size: cover;
		border-radius: var(--radius);
		box-shadow: 0 0 0 1px rgb(60 36 18 / 0.35);
	}
	/* chessground fades drawings to 60%; the brushes set their own opacity instead. */
	.board :global(svg.cg-shapes) {
		opacity: 1;
	}
	.board :global(cg-board square.last-move) {
		background-color: rgb(232 168 40 / 0.42);
	}
	.board :global(cg-board square.selected) {
		background-color: rgb(150 80 20 / 0.5);
	}
	.board :global(cg-board square.move-dest) {
		background: radial-gradient(rgb(43 36 30 / 0.35) 20%, transparent 22%);
	}
	.board :global(cg-board square.oc.move-dest) {
		background: radial-gradient(transparent 0 78%, rgb(43 36 30 / 0.3) 80%);
	}
	.board :global(cg-board square.move-dest:hover) {
		background: rgb(122 69 36 / 0.35);
	}
	.board :global(cg-board square.check) {
		background: radial-gradient(ellipse at center, rgb(162 59 45 / 0.9) 0%, transparent 75%);
	}
	/* Coordinates sit inside the edge squares, in the opposite square's color. */
	.board :global(coords) {
		font-family: var(--serif);
		font-size: 0.7rem;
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
		padding-right: 0.3em;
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
