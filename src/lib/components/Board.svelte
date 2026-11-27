<script lang="ts">
	import { Chessground } from 'chessground';
	import type { Key } from 'chessground/types';
	import { Chess } from 'chessops/chess';
	import { chessgroundDests } from 'chessops/compat';
	import { makeFen } from 'chessops/fen';
	import { parseSquare } from 'chessops/util';
	import 'chessground/assets/chessground.base.css';
	import 'chessground/assets/chessground.brown.css';
	import 'chessground/assets/chessground.cburnett.css';

	const pos = Chess.default();

	function board(el: HTMLElement) {
		const cg = Chessground(el, {
			fen: makeFen(pos.toSetup()),
			turnColor: pos.turn,
			movable: {
				free: false,
				color: pos.turn,
				dests: chessgroundDests(pos),
				events: {
					after: (orig: Key, dest: Key) => {
						const from = parseSquare(orig)!;
						const to = parseSquare(dest)!;
						const promotion = pos.board.get(from)?.role === 'pawn' && (to < 8 || to > 55);
						pos.play({ from, to, promotion: promotion ? 'queen' : undefined });
						cg.set({
							fen: makeFen(pos.toSetup()),
							turnColor: pos.turn,
							check: pos.isCheck(),
							movable: { color: pos.turn, dests: chessgroundDests(pos) }
						});
					}
				}
			}
		});
		return () => cg.destroy();
	}
</script>

<div class="board" {@attach board}></div>

<style>
	.board {
		width: min(100%, 480px);
		aspect-ratio: 1;
	}
</style>
