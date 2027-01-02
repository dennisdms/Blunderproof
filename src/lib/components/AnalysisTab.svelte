<script lang="ts">
	import { resolve } from '$app/paths';
	import type { Analysis } from '#lib/analysis.svelte.js';
	import { LINES, type EngineRef } from '#lib/study.js';
	import { likelySans, pvSans } from '#lib/uci.js';
	import type { Position } from 'chessops/chess';
	import { makeBoardFen } from 'chessops/fen';
	import type { Color, Move, Outcome } from 'chessops/types';
	import { parseUci } from 'chessops/util';
	import EngineLine from './EngineLine.svelte';
	import Glance from './Glance.svelte';
	import San from './San.svelte';

	interface Props {
		engines: EngineRef[];
		/** The engine that runs when analysis is on. */
		engine?: EngineRef;
		analysis?: Analysis;
		on: boolean;
		pos: Position;
		/** The side at the bottom of the board. */
		color: Color;
		/** Moves played to reach `pos`, to number the lines. */
		ply: number;
		outcome?: Outcome;
		ontoggle: () => void;
		onengine: (id: string) => void;
		/** For Maia: the rating it plays like. */
		rating?: number;
		onrating: (rating: number) => void;
		/**
		 * Called with the move under the pointer, or a line's first, to sketch on the board; without one
		 * when it leaves.
		 */
		onpreview?: (move?: Move) => void;
	}

	let {
		engines,
		engine,
		analysis,
		on,
		pos,
		color,
		ply,
		outcome,
		ontoggle,
		onengine,
		rating,
		onrating,
		onpreview
	}: Props = $props();

	const preview = (uci: string) => onpreview?.(parseUci(uci));
	const unpreview = () => onpreview?.();

	/** The move of a line under the pointer, and the position that the line starts from. */
	let pointed = $state.raw<{ pos: Position; pv: string[]; by: HTMLElement }>();
	/** The position after it. Moving on clears it, even without the pointer leaving the move. */
	const glance = $derived.by(() => {
		if (!on || pointed?.pos !== pos) return;
		const after = pos.clone();
		for (const uci of pointed.pv) after.play(parseUci(uci)!);
		return { fen: makeBoardFen(after.board), lastMove: pointed.pv.at(-1), by: pointed.by };
	});

	// Always as many rows as lines asked for, empty until each comes in, so the list keeps its size
	// from the engine starting up to moving through a game.
	const lines = $derived(
		Array.from({ length: LINES }, (_, i) => {
			const l = analysis?.lines[i];
			return l && { ...l, sans: pvSans(pos, l.pv) };
		})
	);
	const human = $derived(engine?.kind === 'human');
	const likely = $derived(likelySans(pos, analysis?.likely ?? []));
	/** Whether what's missing is on its way, rather than waiting for the switch. */
	const loading = $derived(on && analysis?.status !== 'error');
	/** How many moves there are here, as there can't be more lines than that. */
	const legal = $derived([...pos.allDests().values()].reduce((n, to) => n + to.size(), 0));
	/** Rows with a stand-in for as long as they're empty. */
	const expected = $derived(on ? legal : Infinity);

	// Made up, to blur: the shape of lines and likely moves.
	const GHOST_LINES = [
		'1. e4 e5 2. ♘f3 ♘c6 3. ♗b5 a6',
		'1. d4 d5 2. c4 e6 3. ♘c3 ♘f6',
		'1. ♘f3 d5 2. g3 ♘f6 3. ♗g2 e6',
		'1. c4 e5 2. ♘c3 ♘f6 3. ♘f3 ♘c6',
		'1. e3 ♘f6 2. ♘f3 g6 3. d4 ♗g7'
	];
	const GHOST_LIKELY = [42, 21, 12, 9, 6, 4, 3, 2];
</script>

<div class="analysis">
	<div class="head">
		<button
			class="switch"
			role="switch"
			aria-checked={on}
			disabled={engines.length === 0}
			onclick={ontoggle}
		>
			<span class="track"><span class="knob"></span></span>
			<span class="name">Analysis</span>
		</button>
		{#if engines.length > 0 && !human && !(on && (outcome || analysis?.status === 'error'))}
			{#if on && analysis && analysis.depth > 0}
				<span class="depth" title={engine?.name}>depth {analysis.depth}</span>
			{:else}
				<span class="depth ghost" class:loading aria-hidden="true">depth 20</span>
			{/if}
		{/if}
	</div>

	<select
		class="engine"
		aria-label="Engine"
		value={engine?.id ?? ''}
		disabled={engines.length === 0}
		onchange={(e) => onengine(e.currentTarget.value)}
	>
		{#each engines as e (e.id)}
			<option value={e.id}>{e.name}</option>
		{:else}
			<option value="">No engines</option>
		{/each}
	</select>

	{#if engine?.ratings?.length && rating}
		<label class="pick">
			Plays like players rated
			<select value={rating} onchange={(e) => onrating(Number(e.currentTarget.value))}>
				{#each engine.ratings as r (r)}<option value={r}>{r}</option>{/each}
			</select>
		</label>
	{/if}

	<!-- As tall whatever it says, so nothing under it moves. -->
	<div class="result" class:human aria-busy={loading} style:--lines={LINES}>
		{#if engines.length === 0}
			<p class="muted">
				The server has no engines yet. <a href={resolve('/settings')}>Add an engine</a> to see its evaluation
				and best lines here.
			</p>
		{:else if on && analysis?.status === 'error'}
			<p class="error" role="alert">{analysis.error}</p>
		{:else if on && outcome}
			<p>{outcome.winner ? 'Checkmate.' : 'Draw.'} There’s nothing to analyse.</p>
		{:else if human}
			<ol class="likely" aria-label={on ? 'Likely moves' : undefined} aria-hidden={!on}>
				{#each likely as m (m.uci)}
					<li onpointerenter={() => preview(m.uci)} onpointerleave={unpreview}>
						<span class="move"><San san={m.san} /></span>
						<span class="bar"><span style:width="{m.percent}%"></span></span>
						<span class="percent">{Math.round(m.percent)}%</span>
					</li>
				{:else}
					{#each GHOST_LIKELY.slice(0, expected) as percent (percent)}
						<li class="ghost" class:loading aria-hidden="true">
							<span class="move">♘f3</span>
							<span class="bar"><span style:width="{percent}%"></span></span>
							<span class="percent">{percent}%</span>
						</li>
					{/each}
				{/each}
			</ol>
			<p class="muted small">
				How often players rated about {rating} choose each move, as Maia predicts.
			</p>
		{:else}
			<ol class="lines" aria-label={on ? 'Engine lines' : undefined} aria-hidden={!on}>
				{#each lines as l, rank (rank)}
					{#if !l}
						<li class:ghost={rank < expected} class:loading aria-hidden="true">
							{#if rank < expected}
								<span class="score">+0.30</span>
								<span class="pv">{GHOST_LINES[rank % GHOST_LINES.length]}</span>
							{/if}
						</li>
					{:else}
						<li onpointerenter={() => preview(l.pv[0])} onpointerleave={unpreview}>
							<EngineLine
								line={l}
								{ply}
								onhover={(count: number, by: HTMLElement) =>
									(pointed = { pos, pv: l.pv.slice(0, count), by })}
								onleave={() => (pointed = undefined)}
							/>
						</li>
					{/if}
				{/each}
			</ol>
			{#if glance}<Glance {...glance} orientation={color} />{/if}
		{/if}
	</div>
</div>

<style>
	.analysis {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: var(--space-3);
		align-content: start;
		padding: var(--space-1) var(--space-4) var(--space-4);
		font-size: var(--text-s);
	}
	.analysis p {
		margin: 0;
	}
	/* Room for every line, each a row. */
	.result {
		--row: 2rem;
		position: relative;
		min-height: calc(var(--lines) * var(--row));
	}
	/* Room for the eight likeliest moves, and what they are under them. */
	.result.human {
		display: grid;
		grid-template-rows: 13.5rem auto;
		gap: var(--space-3);
		min-height: 16.5rem;
	}
	.head {
		min-height: 1.5rem;
		display: flex;
		align-items: center;
		gap: var(--space-2);
	}
	.switch {
		flex: none;
		display: inline-flex;
		align-items: center;
		gap: var(--space-2);
		border: none;
		background: none;
		padding: 0;
		font-size: var(--text-body);
		font-weight: 600;
		color: var(--fg);
	}
	.switch:hover:not(:disabled) {
		background: none;
	}
	.track {
		position: relative;
		width: 2.75rem;
		height: 1.5rem;
		border-radius: 999px;
		background: var(--border-strong);
		transition: background var(--ease);
	}
	.knob {
		position: absolute;
		top: 0.1875rem;
		left: 0.1875rem;
		width: 1.125rem;
		height: 1.125rem;
		border-radius: 50%;
		background: var(--fg);
		transition:
			transform var(--ease),
			background var(--ease);
	}
	.switch[aria-checked='true'] .track {
		background: var(--accent);
	}
	.switch[aria-checked='true'] .knob {
		background: var(--on-accent);
		transform: translateX(1.25rem);
	}
	.engine {
		justify-self: start;
		max-width: 100%;
	}
	.depth {
		flex: none;
		margin-left: auto;
		padding: 0.05rem var(--space-2);
		border: 1px solid var(--border-strong);
		border-radius: var(--radius);
		font-size: var(--text-xs);
		color: var(--fg-muted);
		font-variant-numeric: tabular-nums;
	}
	.small {
		font-size: var(--text-xs);
	}
	.pick {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-2);
		color: var(--fg-muted);
	}
	.pick select {
		min-width: 0;
	}
	.lines {
		list-style: none;
		margin: 0 calc(-1 * var(--space-2));
		padding: 0;
	}
	/* One row each, cut off where the panel ends. */
	.lines li {
		display: flex;
		gap: var(--space-2);
		align-items: center;
		height: var(--row);
		padding: 0 var(--space-2);
		border-radius: var(--radius);
	}
	.lines li:hover {
		background: var(--bg-raised);
	}
	.score {
		flex: none;
		width: 3.25rem;
		padding: 0 0.25rem;
		border-radius: 6px;
		text-align: center;
		font-weight: 700;
		font-size: var(--text-xs);
		line-height: 1.375rem;
		background: var(--eval-white);
		color: var(--eval-black);
	}
	.pv {
		flex: 1;
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		line-height: var(--row);
		font-family: var(--sans);
		font-size: var(--text-m);
		font-weight: 500;
	}
	/* Proportional, unlike moves elsewhere, to fit more of each line. */
	.pv :global(.san) {
		font-family: inherit;
	}
	.likely {
		list-style: none;
		margin: 0;
		padding: 0;
		display: grid;
		align-content: start;
		gap: var(--space-2);
	}
	.likely li {
		display: grid;
		height: 1.25rem;
		grid-template-columns: 4.5rem 1fr 3rem;
		gap: var(--space-3);
		align-items: center;
	}
	.move {
		font-weight: 600;
	}
	.bar {
		height: 0.375rem;
		border-radius: 999px;
		background: var(--bg-raised);
		overflow: hidden;
	}
	.bar span {
		display: block;
		height: 100%;
		background: var(--accent);
	}
	.percent {
		text-align: right;
		color: var(--fg-muted);
		font-size: var(--text-xs);
	}
	/* A phone: the switch, engine and depth in one row, so the lines start higher. */
	@media (max-width: 760px) {
		.analysis {
			grid-template-columns: auto minmax(0, 1fr) auto;
			align-items: center;
		}
		.analysis > :not(.head, .engine) {
			grid-column: 1 / -1;
		}
		.head {
			display: contents;
		}
		/* The tab right above says it too; still there for screen readers. */
		.name {
			position: absolute;
			clip-path: inset(50%);
		}
		.engine {
			grid-area: 1 / 2;
		}
		.depth {
			grid-area: 1 / 3;
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.track,
		.knob {
			transition: none;
		}
	}
</style>
