<script lang="ts" module>
	/** The most steps a jump over several moves is shown in: more would be too quick to see. */
	export const MOST_STEPS = 20;
</script>

<script lang="ts">
	import { Chessground } from 'chessground';
	import type { Api } from 'chessground/api';
	import type { DrawBrushes, DrawShape } from 'chessground/draw';
	import type { Key } from 'chessground/types';
	import { page } from '$app/state';
	import { tick, untrack } from 'svelte';
	import type { Chess } from 'chessops/chess';
	import { chessgroundDests } from 'chessops/compat';
	import { makeFen } from 'chessops/fen';
	import type { Color, Move } from 'chessops/types';
	import { makeSquare, opposite, parseSquare, squareFile, squareRank } from 'chessops/util';
	import type { Mark } from '#lib/game-report.js';
	import { Glide } from '#lib/glide.js';
	import { makeShape, parseShape, type Shape, type ShapeColor } from '#lib/shapes.js';
	import 'chessground/assets/chessground.base.css';
	import 'chessground/assets/chessground.cburnett.css';

	interface Props {
		pos: Chess;
		orientation?: Color;
		lastMove?: Move;
		/** A move to point out with an arrow, e.g. the book move after a miss. */
		hint?: Move;
		/** Moves to sketch as arrows, e.g. an engine line under the pointer; the last stands out. */
		preview?: Move[];
		/** Arrows and highlighted squares to show. */
		shapes?: Shape[];
		/** Makes `shapes` editable: right-click to draw, with Shift/Alt for other colors. */
		onshapes?: (shapes: Shape[]) => void;
		onmove?: (move: Move) => void;
		/** How good the last move was, as a badge on the piece that made it. */
		mark?: Mark;
	}

	let {
		pos,
		orientation = 'white',
		lastMove,
		hint,
		preview = [],
		shapes = [],
		onshapes,
		onmove,
		mark
	}: Props = $props();

	let cg: Api | undefined;

	// Annotation colors from the Gruvbox palette; `book` is the orange hint arrow.
	const brush = (key: string, color: string) => ({ key, color, opacity: 0.85, lineWidth: 10 });
	const brushes = {
		green: brush('green', '#98971a'),
		red: brush('red', '#cc241d'),
		blue: brush('blue', '#458588'),
		yellow: brush('yellow', '#d79921'),
		book: { ...brush('book', '#d65d0e'), opacity: 0.9 },
		preview: { ...brush('preview', '#fabd2f'), opacity: 0.9 },
		previewFaint: { ...brush('previewFaint', '#fabd2f'), opacity: 0.4 }
	} as Partial<DrawBrushes> as DrawBrushes;

	const colors: string[] = ['green', 'red', 'yellow', 'blue'] satisfies ShapeColor[];

	const toDraw = (shape: Shape): DrawShape => {
		const { color, orig, dest } = parseShape(shape);
		return { orig: orig as Key, dest: dest as Key | undefined, brush: color };
	};
	const fromDraw = (shape: DrawShape): Shape =>
		makeShape({ color: shape.brush as ShapeColor, orig: shape.orig, dest: shape.dest });

	interface Position {
		pos: Chess;
		lastMove?: Move;
	}

	const placement = ({ pos, lastMove }: Position) => ({
		fen: makeFen(pos.toSetup()),
		turnColor: pos.turn,
		check: pos.isCheck(),
		lastMove:
			lastMove && 'from' in lastMove
				? [makeSquare(lastMove.from), makeSquare(lastMove.to)]
				: undefined
	});

	function config() {
		return {
			...placement({ pos, lastMove }),
			orientation,
			premovable: { enabled: false },
			movable: { free: false, color: onmove ? pos.turn : undefined, dests: chessgroundDests(pos) },
			drawable: {
				brushes,
				// While editing, the shapes are the user's drawing and survive clicks to move pieces.
				eraseOnClick: !onshapes,
				// As on Chess.com, an arrow goes to any square, straight unless it's a knight's jump.
				defaultSnapToValidMove: false,
				shapes: onshapes ? shapes.map(toDraw) : [],
				onChange: onshapes
					? (drawn: DrawShape[]) =>
							onshapes(drawn.filter((d) => colors.includes(d.brush ?? '')).map(fromDraw))
					: undefined,
				autoShapes: [
					...(onshapes ? [] : shapes.map(toDraw)),
					...(hint && 'from' in hint
						? [{ orig: makeSquare(hint.from), dest: makeSquare(hint.to), brush: 'book' }]
						: []),
					...preview.flatMap((move, i) =>
						'from' in move
							? [
									{
										orig: makeSquare(move.from),
										dest: makeSquare(move.to),
										brush: i === preview.length - 1 ? 'preview' : 'previewFaint'
									}
								]
							: []
					)
				]
			}
		};
	}

	/** Redraws a straight knight-move arrow as an L: the long leg, then the short one. */
	function bendKnightArrow(line: SVGLineElement) {
		const n = (name: string) => Number(line.getAttribute(name));
		const [x1, y1, x2, y2] = [n('x1'), n('y1'), n('x2'), n('y2')];
		// The line stops short of the target square's center by under a third of a square, and
		// squares are one unit apart, so rounding recovers the move.
		const dx = Math.round(x2 - x1);
		const dy = Math.round(y2 - y1);
		if (Math.abs(dx * dy) !== 2) return;
		const margin = Math.hypot(dx, dy) - Math.hypot(x2 - x1, y2 - y1);
		const longX = Math.abs(dx) === 2;
		const [cx, cy] = longX ? [x1 + dx, y1] : [x1, y1 + dy];
		const [ex, ey] = longX
			? [cx, y1 + dy - Math.sign(dy) * margin]
			: [x1 + dx - Math.sign(dx) * margin, cy];
		const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
		for (const { name, value } of line.attributes)
			if (!['x1', 'y1', 'x2', 'y2'].includes(name)) path.setAttribute(name, value);
		path.setAttribute('d', `M${x1},${y1} L${cx},${cy} L${ex},${ey}`);
		path.setAttribute('fill', 'none');
		path.setAttribute('stroke-linejoin', 'round');
		line.replaceWith(path);
	}

	// chessground draws every arrow as a straight line; bend the knight moves as they appear.
	function bendKnightArrows(el: HTMLElement) {
		const shapes = el.querySelector('svg.cg-shapes > g');
		if (!shapes) return;
		const bend = () => shapes.querySelectorAll('line').forEach(bendKnightArrow);
		bend();
		const observer = new MutationObserver(bend);
		observer.observe(shapes, { childList: true });
		return () => observer.disconnect();
	}

	/** The time between the moves of a jump, in ms, and the most for all of them. */
	const PER_STEP = 40;
	const LONGEST = 440;

	let glide: Glide | undefined;
	/** The positions to show on the way to the next one, if it's to be glided to. */
	let pending: Position[] | undefined;
	/** The position being glided to. */
	let target: string | undefined;
	/** Whether pieces are on their way: the badge waits for its piece to land. */
	let gliding = $state(false);

	/** Has the pieces glide to the position set right after, through these on the way there. */
	export function glideThrough(positions: Position[]) {
		pending = positions;
		// Only for a change made now, not a later one.
		void tick().then(() => (pending = undefined));
	}

	/** Ends a glide early, e.g. to move a piece in the position it goes to. */
	function finishGlide() {
		if (target === undefined) return;
		target = undefined;
		gliding = false;
		glide?.stop();
		cg?.set(config());
	}

	function startGlide(via: Position[], fen: string) {
		target = fen;
		gliding = true;
		glide?.start(
			[
				...via.map((p) => () => cg?.set({ ...placement(p), drawable: { autoShapes: [] } })),
				() => cg?.set(config())
			],
			Math.min(PER_STEP, LONGEST / Math.max(1, via.length)),
			finishGlide
		);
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
		const unbend = bendKnightArrows(el);
		glide = new Glide(cg);
		el.addEventListener('pointerdown', finishGlide, { capture: true });
		return () => {
			el.removeEventListener('pointerdown', finishGlide, { capture: true });
			glide?.stop();
			unbend?.();
			cg?.destroy();
		};
	}

	$effect(() => {
		const next = config();
		// A glide there ends with whatever the props are by then.
		if (target === next.fen) return;
		const via = pending;
		pending = undefined;
		if (via && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
			// Pieces still gliding go on from where they are.
			startGlide(via, next.fen);
			return;
		}
		if (target !== undefined) glide?.stop();
		target = undefined;
		gliding = false;
		cg?.set(next);
	});

	/** The badge's center, in % of the board: the top right corner of the moved piece's square. */
	const badge = $derived.by(() => {
		if (!mark || !lastMove) return;
		// Castling is stored as the king taking its rook, whose square is then empty.
		const square = pos.board.has(lastMove.to) ? lastMove.to : pos.board.kingOf(opposite(pos.turn));
		if (square === undefined) return;
		const [file, rank] = [squareFile(square), squareRank(square)];
		const [col, row] = orientation === 'white' ? [file, 7 - rank] : [7 - file, rank];
		// Kept whole at the board's edges.
		return { x: Math.min(97, (col + 0.95) * 12.5), y: Math.max(3, (row + 0.05) * 12.5) };
	});
</script>

<!-- chessground draws coordinates only when created, so the setting shows or hides them instead. -->
<div class="frame">
	<div class="board" class:bare={page.data.coordinates === false} {@attach board}></div>
	{#if mark && badge && !gliding}
		<span
			class="badge class-icon {mark.id}"
			role="img"
			aria-label={mark.label}
			style:left="{badge.x}%"
			style:top="{badge.y}%"
		>
			{mark.symbol}
		</span>
	{/if}
</div>

<style>
	.frame {
		position: relative;
		container-type: inline-size;
	}
	.badge {
		position: absolute;
		/* Over the pieces, but under one being dragged. */
		z-index: 4;
		translate: -50% -50%;
		width: 1.6em;
		height: 1.6em;
		font-size: 3.6cqi;
		box-shadow: 0 1px 3px rgb(0 0 0 / 0.5);
		pointer-events: none;
	}
	.board {
		--coord-on-light: #6f4529;
		--coord-on-dark: #ebd5b3;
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
	/* Coordinates as chess.com draws them: inside the edge squares, ranks top left and files bottom
	   right, sized and inset in proportion to the board, in the other square's tone. */
	.board {
		container-type: inline-size;
	}
	.board.bare :global(coords) {
		display: none;
	}
	.board :global(coords) {
		font-family: var(--sans);
		font-size: 2.8cqi;
		font-weight: 600;
		line-height: 1;
		opacity: 1;
	}
	.board :global(coords.ranks) {
		top: 0;
		left: 0;
		width: auto;
	}
	.board :global(coords.ranks coord) {
		transform: none;
		padding: 0.5cqi 0 0 0.75cqi;
	}
	.board :global(coords.files) {
		left: 0;
		bottom: 0;
		height: auto;
		text-transform: none;
	}
	.board :global(coords.files coord) {
		text-align: right;
		padding: 0 0.6cqi 0.3cqi 0;
	}
	.board :global(coords coord:nth-child(odd)) {
		color: var(--coord-on-dark);
	}
	.board :global(coords coord:nth-child(even)) {
		color: var(--coord-on-light);
	}
	.board:global(.orientation-black) :global(coords coord:nth-child(odd)) {
		color: var(--coord-on-light);
	}
	.board:global(.orientation-black) :global(coords coord:nth-child(even)) {
		color: var(--coord-on-dark);
	}
</style>
