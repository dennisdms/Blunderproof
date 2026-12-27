<script lang="ts">
	import { resolve } from '$app/paths';
	import type { Analysis } from '#lib/analysis.svelte.js';
	import { LINES, type EngineRef } from '#lib/study.js';
	import { formatScore, pvSans } from '#lib/uci.js';
	import type { Position } from 'chessops/chess';
	import type { Move, Outcome } from 'chessops/types';
	import { parseUci } from 'chessops/util';
	import San from './San.svelte';

	interface Props {
		engines: EngineRef[];
		/** The engine that runs when analysis is on. */
		engine?: EngineRef;
		analysis?: Analysis;
		on: boolean;
		pos: Position;
		/** Moves played to reach `pos`, to number the lines. */
		ply: number;
		outcome?: Outcome;
		ontoggle: () => void;
		onengine: (id: string) => void;
		/** For Maia: the rating it plays like. */
		rating?: number;
		onrating: (rating: number) => void;
		/** Called with the moves under the pointer, to sketch on the board; empty when it leaves. */
		onpreview?: (moves: Move[]) => void;
	}

	let {
		engines,
		engine,
		analysis,
		on,
		pos,
		ply,
		outcome,
		ontoggle,
		onengine,
		rating,
		onrating,
		onpreview
	}: Props = $props();

	/** Previews a line's first `count` moves. */
	const preview = (pv: string[], count = 1) =>
		onpreview?.(
			pv
				.slice(0, count)
				.map(parseUci)
				.filter((m) => m !== undefined)
		);
	const unpreview = () => onpreview?.([]);

	// Always as many rows as lines asked for, empty until each comes in, so the list keeps its size
	// from the engine starting up to moving through a game.
	const lines = $derived(
		Array.from({ length: LINES }, (_, i) => {
			const l = analysis?.lines[i];
			return l && { ...l, sans: pvSans(pos, l.pv) };
		})
	);
	const human = $derived(engine?.kind === 'human');
	// The likeliest moves people play, as SAN; tiny chances are left out.
	const likely = $derived(
		(analysis?.likely ?? [])
			.filter((m) => m.percent >= 1)
			.slice(0, 8)
			.flatMap((m) => pvSans(pos, [m.uci]).map((san) => ({ ...m, san })))
	);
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
			Analysis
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
					<li onpointerenter={() => preview([m.uci])} onpointerleave={unpreview}>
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
						<li onpointerenter={() => preview(l.pv)} onpointerleave={unpreview}>
							<span
								class="score"
								class:black={l.score && ('mate' in l.score ? l.score.mate < 0 : l.score.cp < 0)}
							>
								{formatScore(l.score)}
							</span>
							<span class="pv">
								{#each l.sans as san, i (i)}
									{@const p = ply + i}
									<!-- Kept whole: a move that doesn't fit is left out with its number. -->
									<span class="step">
										{#if p % 2 === 0}<span class="num">{p / 2 + 1}.</span>
										{:else if i === 0}<span class="num">{(p + 1) / 2}…</span>{/if}
										<span
											class="ply"
											role="presentation"
											onpointerenter={() => preview(l.pv, i + 1)}
											onpointerleave={() => preview(l.pv)}
										>
											<San {san} />
										</span>
									</span>
								{/each}
							</span>
						</li>
					{/if}
				{/each}
			</ol>
		{/if}
	</div>
</div>

<style>
	.analysis {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: var(--space-3);
		align-content: start;
		padding: var(--space-3) var(--space-4) var(--space-4);
		font-size: var(--text-s);
	}
	.analysis p {
		margin: 0;
	}
	/* Room for every line, each a row. */
	.result {
		--row: 1.75rem;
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
		font-size: var(--text-m);
		font-weight: 600;
		color: var(--fg);
	}
	.switch:hover:not(:disabled) {
		background: none;
	}
	.track {
		position: relative;
		width: 2rem;
		height: 1.125rem;
		border-radius: 999px;
		background: var(--bg-hover);
		transition: background 0.15s;
	}
	.knob {
		position: absolute;
		top: 0.1875rem;
		left: 0.1875rem;
		width: 0.75rem;
		height: 0.75rem;
		border-radius: 50%;
		background: var(--fg-muted);
		transition:
			transform 0.15s,
			background 0.15s;
	}
	.switch[aria-checked='true'] .track {
		background: var(--accent);
	}
	.switch[aria-checked='true'] .knob {
		background: var(--on-accent);
		transform: translateX(0.875rem);
	}
	.engine {
		justify-self: start;
		max-width: 100%;
		font-size: var(--text-s);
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
		font-size: var(--text-s);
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
		border-radius: 3px;
		text-align: center;
		font-weight: 700;
		font-size: var(--text-xs);
		line-height: 1.375rem;
		background: var(--eval-white);
		color: var(--eval-black);
	}
	.score.black {
		background: var(--eval-black);
		color: var(--eval-white);
		box-shadow: inset 0 0 0 1px var(--border-strong);
	}
	.pv {
		flex: 1;
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		line-height: var(--row);
		font-family: var(--sans);
		font-size: var(--text-s);
		font-weight: 500;
	}
	/* Proportional, unlike moves elsewhere, to fit more of each line. */
	.pv :global(.san) {
		font-family: inherit;
	}
	.step {
		display: inline-block;
		margin-right: 0.3em;
	}
	.ply:hover {
		color: var(--yellow);
	}
	.num {
		color: var(--fg-faint);
		margin-left: 0.15em;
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
	@media (prefers-reduced-motion: reduce) {
		.track,
		.knob {
			transition: none;
		}
	}
</style>
