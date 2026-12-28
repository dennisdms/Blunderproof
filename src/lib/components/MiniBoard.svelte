<script lang="ts">
	import { parseBoardFen } from 'chessops/fen';
	import type { Color } from 'chessops/types';
	import { parseUci, squareFile, squareRank } from 'chessops/util';
	import 'chessground/assets/chessground.cburnett.css';

	/** A small still board, as a picture of a deck or a game. Decorative: name it beside it. */
	interface Props {
		fen: string;
		orientation?: Color;
		/** As UCI, to highlight its squares. */
		lastMove?: string;
	}
	let { fen, orientation = 'white', lastMove }: Props = $props();

	const at = (square: number) => {
		const [file, rank] = [squareFile(square), squareRank(square)];
		const [x, y] = orientation === 'white' ? [file, 7 - rank] : [7 - file, rank];
		return `left: ${x * 12.5}%; top: ${y * 12.5}%`;
	};
	const move = $derived(lastMove ? parseUci(lastMove) : undefined);
	const highlighted = $derived(move ? ('from' in move ? [move.from, move.to] : [move.to]) : []);

	const pieces = $derived(
		[...parseBoardFen(fen.split(' ')[0]).unwrap()].map(([square, piece]) => ({
			square,
			piece,
			at: at(square)
		}))
	);
</script>

<!-- The class and element names are chessground's, for its piece images. -->
<span class="mini cg-wrap" aria-hidden="true">
	{#each highlighted as square (square)}<i style={at(square)}></i>{/each}
	{#each pieces as p (p.square)}<piece class="{p.piece.role} {p.piece.color}" style={p.at}
		></piece>{/each}
</span>

<style>
	.mini {
		position: relative;
		display: block;
		width: 100%;
		aspect-ratio: 1;
		border-radius: var(--radius);
		overflow: hidden;
		background: conic-gradient(
				var(--square-dark) 90deg,
				var(--square-light) 90deg 180deg,
				var(--square-dark) 180deg 270deg,
				var(--square-light) 270deg
			)
			0 0 / 25% 25%;
	}
	i,
	piece {
		position: absolute;
		width: 12.5%;
		height: 12.5%;
		background-size: cover;
	}
	i {
		background: var(--square-last);
	}
</style>
