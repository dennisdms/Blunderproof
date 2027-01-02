<script lang="ts">
	import type { Chess } from 'chessops/chess';
	import { makeBoardFen } from 'chessops/fen';
	import { parseSan } from 'chessops/san';
	import type { Color } from 'chessops/types';
	import { makeUci } from 'chessops/util';
	import type { BookMove, MoveScores, Opening } from '#lib/book.js';
	import { formatScore, winPercent } from '#lib/uci.js';
	import MiniBoard from './MiniBoard.svelte';
	import San from './San.svelte';

	interface Props {
		pos: Chess;
		/** The side the board is seen from. */
		color: Color;
		/** The opening on the board, or the last one passed through on the way here. */
		opening?: Opening;
		/** The known moves from here, the most played first. */
		moves: BookMove[];
		/** What the engine makes of the moves. */
		scores?: MoveScores;
		/** The engine is still working on `scores`; their place is kept. */
		scoring?: boolean;
		onplay: (san: string) => void;
		/** Called with the move under the pointer, to sketch on the board; without one when it leaves. */
		onpreview: (san?: string) => void;
	}

	let { pos, color, opening, moves, scores, scoring = false, onplay, onpreview }: Props = $props();

	const percent = (share: number) => (share < 1 ? '<1%' : `${Math.round(share)}%`);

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
				{@const score = scores?.[m.san]}
				<li>
					<button
						title={m.opening?.name}
						onclick={() => onplay(m.san)}
						onpointerenter={() => onpreview(m.san)}
						onfocus={() => onpreview(m.san)}
						onblur={() => onpreview()}
					>
						<MiniBoard {...picture(m.san)} orientation={color} />
						<span class="about">
							<span class="move"><San san={m.san} /></span>
							{#if m.opening}<span class="name">{short(m.opening.name)}</span>{/if}
							{#if m.share !== undefined || score || scoring}
								<span class="bars">
									{#if m.share !== undefined}
										<span class="bar played" title="Played in {percent(m.share)} of games">
											<span style:width="{m.share}%"></span>
										</span>
										<span class="value">{percent(m.share)}</span>
									{/if}
									{#if score}
										<span class="bar score" title="Evaluation {formatScore(score)}">
											<span style:width="{winPercent(score)}%"></span>
										</span>
										<span class="value">{formatScore(score)}</span>
									{:else if scoring}
										<span class="bar"></span>
										<span class="value">…</span>
									{/if}
								</span>
							{/if}
						</span>
					</button>
				</li>
			{/each}
		</ul>
	{:else}
		<p class="muted">End of the opening book.</p>
	{/if}
	{#if moves.some((m) => m.share !== undefined)}
		<p class="credit">
			Moves from <a href="https://github.com/dennisdms/chess-openings-db">chess-openings-db</a>,
			based on
			<a href="https://database.lichess.org/#broadcasts">Lichess broadcasts</a>
			(<a href="https://creativecommons.org/licenses/by-sa/4.0/">CC BY-SA 4.0</a>)
		</p>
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
		justify-content: stretch;
		align-items: center;
		column-gap: var(--space-4);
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
	.about {
		display: grid;
		gap: var(--space-1);
		min-width: 0;
	}
	.move {
		font-size: 1.5rem;
		font-weight: 700;
		line-height: 1.2;
	}
	.name {
		font-size: var(--text-m);
		line-height: 1.35;
		color: var(--fg-muted);
	}
	/* How often it's played, and who it's better for: a bar each, with its number beside it. */
	.bars {
		display: grid;
		grid-template-columns: minmax(0, 1fr) auto;
		align-items: center;
		gap: var(--space-1) var(--space-2);
		margin-top: var(--space-1);
	}
	.bar {
		display: block;
		height: 0.5rem;
		border-radius: 999px;
		overflow: hidden;
		background: var(--bg-hover);
	}
	.bar > span {
		display: block;
		height: 100%;
		min-width: 2px;
	}
	.played > span {
		background: var(--accent);
	}
	.score {
		background: var(--eval-black);
		box-shadow: inset 0 0 0 1px var(--border-strong);
	}
	.score > span {
		background: var(--eval-white);
	}
	.value {
		font-size: var(--text-s);
		font-variant-numeric: tabular-nums;
		min-width: 2.75rem;
		text-align: right;
		color: var(--fg-muted);
	}
	.credit {
		margin: 0;
		font-size: var(--text-s);
		color: var(--fg-muted);
	}
	.credit a {
		color: inherit;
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
