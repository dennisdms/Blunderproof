<script lang="ts">
	import { Chessground } from 'chessground';
	import type { Api } from 'chessground/api';
	import type { Key } from 'chessground/types';
	import { untrack } from 'svelte';
	import type { Chess } from 'chessops/chess';
	import { chessgroundDests } from 'chessops/compat';
	import { makeFen } from 'chessops/fen';
	import type { Color, Move } from 'chessops/types';
	import { makeSquare, parseSquare } from 'chessops/util';
	import 'chessground/assets/chessground.base.css';
	import 'chessground/assets/chessground.brown.css';
	import 'chessground/assets/chessground.cburnett.css';

	interface Props {
		pos: Chess;
		orientation?: Color;
		lastMove?: Move;
		onmove?: (move: Move) => void;
	}

	let { pos, orientation = 'white', lastMove, onmove }: Props = $props();

	let cg: Api | undefined;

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
			movable: { free: false, color: onmove ? pos.turn : undefined, dests: chessgroundDests(pos) }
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
</style>
