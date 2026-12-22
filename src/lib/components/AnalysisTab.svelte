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
	// as you move through a game instead of collapsing and growing back.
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
		{#if on && !human && analysis?.status === 'ready' && analysis.depth > 0}
			<span class="depth">depth {analysis.depth}</span>
		{/if}
	</div>

	{#if engines.length > 1}
		<label class="pick">
			Engine
			<select value={engine?.id} onchange={(e) => onengine(e.currentTarget.value)}>
				{#each engines as e (e.id)}<option value={e.id}>{e.name}</option>{/each}
			</select>
		</label>
	{:else if engine}
		<p class="muted small">{analysis?.name ?? engine.name}</p>
	{/if}
	{#if engine?.ratings?.length && rating}
		<label class="pick">
			Plays like players rated
			<select value={rating} onchange={(e) => onrating(Number(e.currentTarget.value))}>
				{#each engine.ratings as r (r)}<option value={r}>{r}</option>{/each}
			</select>
		</label>
	{/if}

	{#if engines.length === 0}
		<p class="muted">
			The server has no engines yet. <a href={resolve('/settings')}>Add an engine</a> to see its evaluation
			and best lines here.
		</p>
	{:else if !on}
		<p class="muted">
			{human
				? 'Turn on analysis to see the moves players at this level are likely to make here.'
				: 'Turn on analysis to see the engine’s best lines in this position.'}
		</p>
	{:else if analysis?.status === 'error'}
		<p class="error" role="alert">{analysis.error}</p>
	{:else if outcome}
		<p>{outcome.winner ? 'Checkmate.' : 'Draw.'} There’s nothing to analyse.</p>
	{:else if human}
		{#if analysis?.status !== 'ready' || likely.length === 0}
			<p class="muted">Thinking…</p>
		{:else}
			<ol class="likely" aria-label="Likely moves">
				{#each likely as m (m.uci)}
					<li onpointerenter={() => preview([m.uci])} onpointerleave={unpreview}>
						<span class="move"><San san={m.san} /></span>
						<span class="bar"><span style:width="{m.percent}%"></span></span>
						<span class="percent">{Math.round(m.percent)}%</span>
					</li>
				{/each}
			</ol>
			<p class="muted small">
				How often players rated about {rating} choose each move, as Maia predicts.
			</p>
		{/if}
	{:else if analysis?.status !== 'ready'}
		<p class="muted">Thinking…</p>
	{:else}
		<ol class="lines" aria-label="Engine lines">
			{#each lines as l, rank (rank)}
				{#if !l}
					<li class="waiting" aria-hidden="true">
						<span class="score"></span><span class="pv"></span>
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
								<!-- A move and its number stay together when the line wraps. -->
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
	.head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-4);
	}
	.switch {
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
	.depth {
		font-family: var(--mono);
		font-size: var(--text-xs);
		color: var(--fg-muted);
		padding: 0.05rem var(--space-2);
		border: 1px solid var(--border-strong);
		border-radius: var(--radius);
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
	/* Tight rows, as chess.com has them, each line wrapping to a second row so more of it fits. */
	.lines li {
		display: flex;
		gap: var(--space-2);
		align-items: flex-start;
		padding: 0.1875rem var(--space-2);
		border-radius: var(--radius);
	}
	/* A line still to come: its row, kept empty. */
	.lines li.waiting .score {
		visibility: hidden;
	}
	.lines li:hover {
		background: var(--bg-raised);
	}
	.score {
		flex: none;
		min-width: 3rem;
		padding: 0 0.25rem;
		border-radius: 3px;
		text-align: center;
		font-family: var(--mono);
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
		display: -webkit-box;
		-webkit-box-orient: vertical;
		-webkit-line-clamp: 2;
		line-clamp: 2;
		min-width: 0;
		overflow: hidden;
		line-height: 1.375rem;
		min-height: 2.75rem;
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
		white-space: nowrap;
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
		gap: var(--space-2);
		font-family: var(--mono);
	}
	.likely li {
		display: grid;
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
