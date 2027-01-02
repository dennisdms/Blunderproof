<script lang="ts">
	import { parseUci, squareFile, squareRank } from 'chessops/util';
	import MiniBoard from '#lib/components/MiniBoard.svelte';
	import San from '#lib/components/San.svelte';
	import type { TacticPosition } from '#lib/server/database-tactics.js';
	import { formatDay } from '../format-day';
	import { KINDS } from '#lib/tactics.js';

	/** A position with a tactic in it: what was played, and what was there. */
	interface Props {
		position: TacticPosition;
		href: string;
		/** The player, or nothing if it's the user. */
		player?: string;
		/** Whether to say what it cost. */
		cost?: boolean;
	}
	let { position: p, href, player, cost = false }: Props = $props();

	const who = $derived(p.outcome === 'spared' ? p.opponent : (player ?? 'You'));

	/** From and to, in squares from the top left of the board. */
	const line = $derived.by(() => {
		const move = parseUci(p.tactic[0]);
		if (!move || !('from' in move)) return undefined;
		const at = (square: number) => {
			const [file, rank] = [squareFile(square), squareRank(square)];
			return p.side === 'white' ? [file + 0.5, 7.5 - rank] : [7.5 - file, rank + 0.5];
		};
		const [[x1, y1], [x2, y2]] = [at(move.from), at(move.to)];
		const length = Math.hypot(x2 - x1, y2 - y1);
		// It stops short of the middle, for the tip.
		const short = (length - 0.45) / length;
		return { x1, y1, x2: x1 + (x2 - x1) * short, y2: y1 + (y2 - y1) * short };
	});
</script>

<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- resolved by the page -->
<a {href} class={p.outcome}>
	<span class="board">
		<MiniBoard fen={p.fen} orientation={p.side} lastMove={p.played[0]} />
		{#if line}
			<svg viewBox="0 0 8 8" aria-hidden="true">
				<defs>
					<marker
						id="tip-{p.id}"
						viewBox="0 0 4 4"
						refX="1.5"
						refY="2"
						markerWidth="3"
						orient="auto"
					>
						<path d="M0 0L4 2L0 4z" />
					</marker>
				</defs>
				<line {...line} marker-end="url(#tip-{p.id})" />
			</svg>
		{/if}
	</span>
	<span class="title">
		{KINDS[p.kind].one}
		{p.outcome === 'allowed' ? 'allowed' : p.outcome === 'missed' ? 'missed' : 'not punished'}
	</span>
	<span>
		{who} played <San san={p.played[1]} />,
		{p.outcome === 'allowed' ? 'allowing' : 'missing'}
		<b><San san={p.tactic[1]} /></b>
	</span>
	<span class="muted">{p.opponent}{p.playedAt ? `, ${formatDay(p.playedAt)}` : ''}</span>
	{#if cost}<span class="muted">
			{Math.round(p.cost)}% of {who === 'You' ? 'your' : 'their'} winning chances
		</span>{/if}
</a>

<style>
	a {
		display: grid;
		align-content: start;
		gap: 2px;
		font-size: var(--text-s);
		color: var(--fg);
	}
	a:hover {
		text-decoration: none;
	}
	a:hover .title {
		color: var(--accent);
	}
	.board {
		position: relative;
		margin-bottom: var(--space-2);
	}
	svg {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
	}
	line {
		stroke-width: 0.16;
		stroke-linecap: round;
		opacity: 0.9;
	}
	/* What was done to the player in red, what was missed in green. */
	.allowed line {
		stroke: var(--blunder);
	}
	.allowed path {
		fill: var(--blunder);
	}
	.missed line,
	.spared line {
		stroke: var(--best);
	}
	.missed path,
	.spared path {
		fill: var(--best);
	}
	.title {
		font-size: var(--text-m);
		font-weight: 600;
	}
</style>
