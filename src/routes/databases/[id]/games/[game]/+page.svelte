<script lang="ts">
	import { enhance } from '$app/forms';
	import type { Move } from 'chessops/types';
	import { Chess } from 'chessops/chess';
	import { parseFen } from 'chessops/fen';
	import { parseUci } from 'chessops/util';
	import { resolve } from '$app/paths';
	import EvalGraph from '#lib/components/EvalGraph.svelte';
	import Study from '#lib/components/Study.svelte';
	import { GameAnalyses } from '#lib/game-analysis.svelte.js';
	import { formatTimeControl, gameTree, replay } from '#lib/games.js';
	import { CLASSES, FLAGGED, gameAccuracy, judge, whiteWin, type MoveClass } from '#lib/review.js';
	import type { Tab } from '#lib/study.js';
	import { formatScore, pvSans } from '#lib/uci.js';
	import { addMove, type Path, type Tree } from '#lib/tree.js';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const g = $derived(data.game);
	// The game's moves; moves played on the board are explored as side lines, not saved.
	let tree = $derived<Tree>(gameTree(data.game.moves));
	// Back to the start when another game opens.
	let path = $derived<Path>(data.game.id ? [] : []);
	let tab = $state<Tab>('moves');
	/** The game's own moves, for Forward to follow back into the game. */
	const mainLine = $derived(g.moves.map(() => 0));

	const analyses = new GameAnalyses(() => ({ gameId: data.game.id, analyses: data.analyses }));
	let engineId = $derived(data.engine);
	/** The analysis with the engine picked. */
	const current = $derived(analyses.find(engineId));
	const accuracy = $derived(current?.status === 'done' ? gameAccuracy(current.evals) : undefined);
	const analysed = $derived(Math.max(0, (current?.evals.length ?? 0) - 1));

	const replayed = $derived(replay(g.moves));
	const ucis = $derived(replayed.ucis);
	const evals = $derived(current?.evals ?? []);
	const verdicts = $derived(judge(ucis, evals, data.bookPlies));
	const positions = $derived(Array.from({ length: g.moves.length + 1 }, (_, i) => evals[i]));
	const wins = $derived(positions.map((e) => e && whiteWin(e)));
	const labels = $derived(
		positions.map((e) =>
			!e
				? undefined
				: e.end
					? { white: '1–0', black: '0–1', draw: '½–½' }[e.end]
					: e.score && formatScore(e.score)
		)
	);

	/** The position on the board as a ply of the game, or undefined in a side line. */
	const ply = $derived(
		path.length <= g.moves.length && path.every((i) => i === 0) ? path.length : undefined
	);
	const classOf = (id: MoveClass) => CLASSES.find((c) => c.id === id)!;
	const SYMBOLS: Record<MoveClass, string> = {
		book: '≡',
		best: '★',
		excellent: '✓',
		good: '·',
		inaccuracy: '?!',
		mistake: '?',
		blunder: '??'
	};
	/** How a move's class reads after "e4 is". */
	const VERDICTS: Record<MoveClass, string> = {
		book: 'a book move',
		best: 'best',
		excellent: 'excellent',
		good: 'good',
		inaccuracy: 'an inaccuracy',
		mistake: 'a mistake',
		blunder: 'a blunder'
	};
	function mark(p: Path) {
		if (p.length === 0 || p.some((i) => i !== 0)) return undefined;
		const v = verdicts[p.length - 1];
		return v && { id: v.class, label: classOf(v.class).label, symbol: SYMBOLS[v.class] };
	}
	const marks = $derived(
		verdicts.flatMap((v, i) =>
			v && FLAGGED.includes(v.class)
				? [{ ply: i + 1, id: v.class, label: classOf(v.class).label }]
				: []
		)
	);
	// After a move that wasn't the engine's choice, an arrow shows what it wanted instead.
	const verdict = $derived(ply ? verdicts[ply - 1] : undefined);
	const hint = $derived.by(() => {
		if (!ply || !verdict || verdict.class === 'best' || verdict.class === 'book') return undefined;
		const best = evals[ply - 1]?.pv?.[0];
		return best ? parseUci(best) : undefined;
	});
	/** The engine's move instead, as SAN. */
	const bestSan = $derived.by(() => {
		const uci = ply && hint ? evals[ply - 1]?.pv?.[0] : undefined;
		if (!ply || !uci) return undefined;
		const pos = Chess.fromSetup(parseFen(replayed.fens[ply - 1]).unwrap()).unwrap();
		return pvSans(pos, [uci])[0];
	});
	const evaluation = $derived(
		ply !== undefined && wins[ply] !== undefined
			? { win: wins[ply], label: labels[ply]! }
			: undefined
	);

	/** Each side's move count per class. */
	const counts = $derived(
		CLASSES.map((c) => ({
			...c,
			white: verdicts.filter((v, i) => i % 2 === 0 && v?.class === c.id).length,
			black: verdicts.filter((v, i) => i % 2 === 1 && v?.class === c.id).length
		}))
	);

	/** Each side's clock at the position on the board, from the last move they made. */
	const clocks = $derived.by(() => {
		if (!g.clocks || ply === undefined) return undefined;
		const at = (side: 0 | 1) => {
			for (let i = ply - 1; i >= 0; i--)
				if (i % 2 === side && g.clocks![i] != null) return g.clocks![i]!;
			return undefined;
		};
		return { white: at(0), black: at(1) };
	});
	const formatClock = (s: number | undefined) => {
		if (s === undefined) return '—';
		const h = Math.floor(s / 3600);
		const m = Math.floor((s % 3600) / 60);
		const sec = Math.floor(s % 60);
		return h
			? `${h}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`
			: `${m}:${String(sec).padStart(2, '0')}`;
	};

	function play(move: Move) {
		const result = addMove(tree, path, move);
		tree = result.tree;
		path = result.path;
	}

	const siteOf = (link: string) =>
		({ 'www.chess.com': 'Chess.com', 'lichess.org': 'Lichess' })[new URL(link).hostname] ??
		new URL(link).hostname;

	const results: Record<string, string> = { '1-0': '1–0', '0-1': '0–1', '1/2-1/2': '½–½' };
	const date = $derived(
		g.playedAt?.toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' })
	);
</script>

<svelte:head><title>{g.white} vs {g.black} · Blunderproof</title></svelte:head>

{#snippet head()}
	<div class="head">
		<span class="crumb">
			<a href={resolve('/databases/[id]', { id: data.database.id })}>{data.database.name}</a>
			<span aria-hidden="true">/</span>
		</span>
		<h1>
			<span>
				{g.white}{#if g.whiteElo}<span class="elo">{g.whiteElo}</span>{/if}
			</span>
			<span class="vs">–</span>
			<span>
				{g.black}{#if g.blackElo}<span class="elo">{g.blackElo}</span>{/if}
			</span>
		</h1>
		<div class="meta">
			<span>{results[g.result] ?? g.result}</span>
			{#if g.timeControl}<span>{formatTimeControl(g.timeControl)}</span>{/if}
			{#if date}<span>{date}</span>{/if}
			{#if data.opening}<span title={data.opening.eco}>{data.opening.name}</span>{/if}
			{#if g.link}
				<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- another site -->
				<a href={g.link} target="_blank" rel="noreferrer">View on {siteOf(g.link)}</a>
			{/if}
		</div>
	</div>
{/snippet}

<Study
	top={head}
	engines={data.engines}
	{tree}
	{path}
	onselect={(p: Path) => (path = p)}
	color={g.side}
	follow={mainLine}
	bind:tab
	onmove={play}
	{hint}
	{evaluation}
	{mark}
	notesLabel="Summary"
>
	{#snippet caption()}
		{#if ply === undefined}
			Exploring a side line.
		{:else if verdict && bestSan && hint}
			<span class="verdict {verdict.class}">
				{g.moves[ply - 1]} is {VERDICTS[verdict.class]}
			</span>; best was
			<span class="san">{bestSan}</span>.
		{:else if verdict}
			<span class="verdict {verdict.class}">
				{g.moves[ply - 1]} is {VERDICTS[verdict.class]}.
			</span>
		{:else}
			{ply === 0
				? 'Start of the game.'
				: `Move ${Math.ceil(ply / 2)} of ${Math.ceil(g.moves.length / 2)}.`}
		{/if}
		{#if clocks}
			<span class="clocks">
				<span title="White’s clock">○ {formatClock(clocks.white)}</span>
				<span title="Black’s clock">● {formatClock(clocks.black)}</span>
			</span>
		{/if}
	{/snippet}

	{#snippet notes()}
		<div class="summary">
			{#if data.opening}
				<p><span class="muted">{data.opening.eco}</span> {data.opening.name}</p>
			{/if}
			{#if !current}
				<p class="muted">Analyse the game to see each side’s accuracy and moves by class.</p>
			{:else}
				<table>
					<thead>
						<tr>
							<th scope="col"></th>
							<th scope="col">White</th>
							<th scope="col">Black</th>
						</tr>
					</thead>
					<tbody>
						<tr class="acc">
							<th scope="row">Accuracy</th>
							<td>{accuracy ? accuracy.white.toFixed(1) : '…'}</td>
							<td>{accuracy ? accuracy.black.toFixed(1) : '…'}</td>
						</tr>
						{#each counts as c (c.id)}
							<tr>
								<th scope="row"><span class="mark {c.id}">{SYMBOLS[c.id]}</span> {c.label}</th>
								<td>{c.white}</td>
								<td>{c.black}</td>
							</tr>
						{/each}
					</tbody>
				</table>
				<p class="muted">{current.engineName}, depth {current.depth}.</p>
			{/if}
		</div>
	{/snippet}

	{#snippet actions()}
		<div class="analysis">
			{#if data.searchers.length === 0}
				<p class="muted">
					<a href={resolve('/engines')}>Install an engine</a> to analyse the game.
				</p>
			{:else}
				<div class="row">
					<select bind:value={engineId} aria-label="Analyse with">
						{#each data.searchers as e (e.id)}<option value={e.id}>{e.name}</option>{/each}
					</select>
					{#if current?.status === 'queued' || current?.status === 'running'}
						<span role="status" class="muted">
							{current.status === 'queued'
								? 'Waiting for the engine…'
								: `Analysing move ${analysed} of ${g.moves.length}…`}
						</span>
						<button onclick={() => analyses.cancel(current.engineId)}>Cancel</button>
					{:else}
						<button class:primary={!current} onclick={() => engineId && analyses.start(engineId)}>
							{current ? 'Analyse again' : 'Analyse'}
						</button>
					{/if}
				</div>
				{#if current?.status === 'failed'}<p class="error" role="alert">{current.error}</p>{/if}
				{#if analyses.error}<p class="error" role="alert">{analyses.error}</p>{/if}
				{#if current && current.evals.length > 0}
					<EvalGraph
						{wins}
						{labels}
						sans={g.moves}
						{marks}
						current={ply}
						onselect={(p: number) => (path = mainLine.slice(0, p))}
					/>
				{/if}
				{#if accuracy}
					<p class="accuracy">
						Accuracy <span>White {accuracy.white.toFixed(1)}</span>
						<span>Black {accuracy.black.toFixed(1)}</span>
					</p>
				{/if}
			{/if}
		</div>
	{/snippet}

	{#snippet corner()}
		<form method="POST" action="?/side" use:enhance>
			<input type="hidden" name="side" value={g.side === 'white' ? 'black' : 'white'} />
			<button class="flip" aria-label="Flip board" title="Flip board">
				<svg viewBox="0 0 24 24" aria-hidden="true">
					<path d="M7 4v16M7 4 3.5 7.5M7 4l3.5 3.5M17 20V4m0 16-3.5-3.5M17 20l3.5-3.5" />
				</svg>
			</button>
		</form>
	{/snippet}
</Study>

<style>
	.head {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		gap: var(--space-1) var(--space-4);
	}
	.crumb {
		display: flex;
		gap: var(--space-2);
		font-size: var(--text-s);
		color: var(--fg-faint);
	}
	h1 {
		margin: 0;
		font-size: var(--text-l);
		display: flex;
		gap: var(--space-2);
	}
	.vs {
		color: var(--fg-faint);
	}
	.elo {
		margin-left: var(--space-1);
		font-family: var(--mono);
		font-size: var(--text-xs);
		font-weight: 400;
		color: var(--fg-faint);
	}
	.meta {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-3);
		font-size: var(--text-s);
		color: var(--fg-muted);
	}
	.flip {
		display: grid;
		place-items: center;
		padding: var(--space-1);
	}
	.flip svg {
		width: 1rem;
		height: 1rem;
		fill: none;
		stroke: currentColor;
		stroke-width: 1.8;
		stroke-linecap: round;
		stroke-linejoin: round;
	}
	.clocks {
		display: inline-flex;
		gap: var(--space-3);
		margin-left: var(--space-3);
		font-family: var(--mono);
		color: var(--fg-muted);
	}
	.verdict.inaccuracy {
		color: var(--yellow);
	}
	.verdict.mistake {
		color: var(--accent);
	}
	.verdict.blunder {
		color: var(--danger);
	}
	.summary {
		font-size: var(--text-s);
	}
	.summary p {
		margin: 0 0 var(--space-3);
	}
	table {
		width: 100%;
		border-collapse: collapse;
		margin-bottom: var(--space-3);
	}
	th,
	td {
		padding: 2px var(--space-2);
		text-align: right;
		font-weight: 400;
	}
	thead th {
		font-family: var(--mono);
		font-size: var(--text-xs);
		text-transform: uppercase;
		letter-spacing: 0.06em;
		color: var(--fg-faint);
	}
	tbody th {
		text-align: left;
		color: var(--fg-muted);
	}
	td {
		font-family: var(--mono);
	}
	tr.acc td {
		font-weight: 600;
		color: var(--fg);
	}
	.mark {
		display: inline-block;
		width: 1.5em;
		font-family: var(--mono);
		font-size: var(--text-xs);
		color: var(--fg-faint);
	}
	.mark.inaccuracy {
		color: var(--yellow);
	}
	.mark.mistake {
		color: var(--accent);
	}
	.mark.blunder {
		color: var(--danger);
	}
	.analysis {
		display: grid;
		gap: var(--space-2);
		font-size: var(--text-s);
	}
	.analysis p {
		margin: 0;
	}
	.row {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-2) var(--space-3);
	}
	.row select {
		flex: 1 1 8rem;
		min-width: 0;
	}
	.accuracy {
		display: flex;
		gap: var(--space-3);
		color: var(--fg-muted);
	}
	.accuracy span {
		font-family: var(--mono);
		color: var(--fg);
	}
</style>
