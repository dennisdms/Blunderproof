<script lang="ts">
	import type { Chess } from 'chessops/chess';
	import { makeBoardFen } from 'chessops/fen';
	import { parseSan } from 'chessops/san';
	import type { Color } from 'chessops/types';
	import { makeUci } from 'chessops/util';
	import type { BookMove, Opening } from '#lib/book.js';
	import MiniBoard from './MiniBoard.svelte';
	import San from './San.svelte';

	interface Props {
		pos: Chess;
		/** The side the board is seen from. */
		color: Color;
		/** The opening on the board, or the last one passed through on the way here. */
		opening?: Opening;
		/** The known moves from here, those with the most named lines first. */
		moves: BookMove[];
		onplay: (san: string) => void;
		/** Called with the move under the pointer, to sketch on the board; without one when it leaves. */
		onpreview: (san?: string) => void;
	}

	let { pos, color, opening, moves, onplay, onpreview }: Props = $props();

	/** An opening's name without what it shares with the one on the board, or else without its family. */
	function short(name: string) {
		if (opening && name.startsWith(opening.name))
			return name.slice(opening.name.length).replace(/^[:,]\s*/, '') || name;
		return name.split(/:\s+/)[1] ?? name;
	}

	/** The position a move leads to. */
	function picture(san: string) {
		const move = parseSan(pos, san)!;
		const after = pos.clone();
		after.play(move);
		return { fen: makeBoardFen(after.board), lastMove: makeUci(move) };
	}
	// On a phone the moves are a row to swipe through: at each position it starts over.
	let list: HTMLElement | undefined = $state();
	$effect(() => {
		void moves;
		if (list) list.scrollLeft = 0;
	});
</script>

<div class="openings">
	<div class="current">
		{#if opening}
			<h3>{opening.name}</h3>
			<span class="eco">{opening.eco}</span>
		{:else}
			<h3>Starting position</h3>
		{/if}
	</div>
	{#if moves.length}
		<ul aria-label="Opening moves" bind:this={list} onpointerleave={() => onpreview()}>
			{#each moves as m (m.san)}
				<li>
					<button
						title={m.opening?.name}
						onclick={() => onplay(m.san)}
						onpointerenter={() => onpreview(m.san)}
						onfocus={() => onpreview(m.san)}
						onblur={() => onpreview()}
					>
						<MiniBoard {...picture(m.san)} orientation={color} />
						<span class="move"><San san={m.san} /></span>
						{#if m.opening}<span class="name">{short(m.opening.name)}</span>{/if}
					</button>
				</li>
			{/each}
		</ul>
	{:else}
		<p class="muted">Out of book: no named opening goes on from here.</p>
	{/if}
</div>

<style>
	.openings {
		display: grid;
		gap: var(--space-4);
	}
	.current {
		display: flex;
		align-items: baseline;
		justify-content: space-between;
		gap: var(--space-3);
	}
	h3 {
		margin: 0;
		font-size: var(--text-body);
	}
	.eco {
		flex: none;
		font-size: var(--text-s);
		color: var(--fg-muted);
	}
	ul {
		list-style: none;
		margin: 0;
		padding: 0;
		display: grid;
		gap: var(--space-2);
	}
	li {
		min-width: 0;
	}
	button {
		display: grid;
		grid-template-columns: 7.5rem minmax(0, 1fr);
		grid-template-rows: 1fr auto auto 1fr;
		justify-content: stretch;
		align-items: start;
		column-gap: var(--space-4);
		row-gap: var(--space-1);
		width: 100%;
		height: 100%;
		padding: var(--space-2);
		border: 1px solid var(--border);
		border-radius: var(--radius-m);
		background: var(--bg-raised);
		color: var(--fg);
		font-weight: 400;
		text-align: left;
	}
	button:hover:not(:disabled) {
		border-color: var(--accent);
		background: var(--bg-hover);
	}
	/* The picture, with the move and its name beside it. */
	button > :global(.mini) {
		grid-row: 1 / -1;
	}
	.move {
		grid-area: 2 / 2;
		font-size: 1.5rem;
		font-weight: 700;
		line-height: 1.2;
	}
	.name {
		grid-area: 3 / 2;
		font-size: var(--text-m);
		line-height: 1.35;
		color: var(--fg-muted);
	}
	/* A phone: one row to swipe through, so the board stays in view. */
	@media (max-width: 760px) {
		.openings {
			gap: var(--space-3);
		}
		ul {
			display: flex;
			margin: 0 calc(-1 * var(--space-4));
			padding: 0 var(--space-4);
			overflow-x: auto;
			overscroll-behavior-x: contain;
			scroll-padding: 0 var(--space-4);
			scroll-snap-type: x proximity;
			scrollbar-width: none;
		}
		li {
			flex: none;
			width: 8.5rem;
			scroll-snap-align: start;
		}
		button {
			display: flex;
			flex-direction: column;
			align-items: stretch;
			justify-content: flex-start;
			gap: var(--space-1);
		}
		.move {
			margin-top: var(--space-1);
			font-size: var(--text-l);
		}
		.name {
			font-size: var(--text-s);
		}
		.openings {
			grid-template-columns: minmax(0, 1fr);
		}
	}
</style>
