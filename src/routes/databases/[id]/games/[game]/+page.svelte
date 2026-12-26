<script lang="ts">
	import { enhance } from '$app/forms';
	import { invalidateAll } from '$app/navigation';
	import type { Move } from 'chessops/types';
	import { resolve } from '$app/paths';
	import DeleteReview from '#lib/components/DeleteReview.svelte';
	import Player from '#lib/components/Player.svelte';
	import GameReport from '#lib/components/GameReport.svelte';
	import Study from '#lib/components/Study.svelte';
	import { GameAnalyses } from '#lib/game-analysis.svelte.js';
	import { clocksAt, gameTree, moveTimes, replay } from '#lib/games.js';
	import { gameReport } from '#lib/game-report.js';
	import { CAUSES } from '#lib/targets.js';
	import type { Tab } from '#lib/study.js';
	import { addMove, type Path, type Tree } from '#lib/tree.js';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	const g = $derived(data.game);
	// The game's moves; moves played on the board are explored as side lines, not saved.
	let tree = $derived<Tree>(gameTree(data.game.moves));
	// Back to the start when another game opens, or to the ply asked for.
	let path = $derived<Path>(data.game.moves.slice(0, data.ply).map(() => 0));
	let tab = $state<Tab>('moves');
	/** The Analysis tab's switch: with it off, nothing of the analysis shows. */
	let on = $state(false);
	/** The game's own moves, for Forward to follow back into the game. */
	const mainLine = $derived(g.moves.map(() => 0));

	const analyses = new GameAnalyses(() => ({ gameId: data.game.id, analyses: data.analyses }));
	/** The analysis a waiting review needs: done, it's being prepared; failed or gone, it's stuck. */
	const reviewAnalysis = $derived(
		data.review?.status === 'waiting' ? analyses.find(data.review.engineId) : undefined
	);
	const reviewStuck = $derived(
		data.review?.status === 'waiting' && (!reviewAnalysis || reviewAnalysis.status === 'failed')
	);
	// A waiting review is ready once its analysis and lines are done: check for that.
	$effect(() => {
		if (data.review?.status !== 'waiting' || reviewStuck) return;
		const timer = setInterval(() => void invalidateAll(), 1500);
		return () => clearInterval(timer);
	});
	let engineId = $derived(data.engine);
	/** The analysis with the engine picked. */
	const current = $derived(analyses.find(engineId));
	const analysed = $derived(Math.max(0, (current?.evals.length ?? 0) - 1));

	const replayed = $derived(replay(g.moves));
	const report = $derived(gameReport(replayed.ucis, current?.evals ?? [], data.bookPlies));

	/** The position on the board as a ply of the game, or undefined in a side line. */
	const ply = $derived(
		path.length <= g.moves.length && path.every((i) => i === 0) ? path.length : undefined
	);
	const evaluation = $derived(on ? report.evaluation(ply) : undefined);

	/** Each side's clock at the position on the board, and whose is running. */
	const clocks = $derived(ply === undefined ? undefined : clocksAt(g.clocks, g.timeControl, ply));
	/** How long each of the game's moves took. */
	const times = $derived(moveTimes(g.clocks, g.timeControl));
	const spent = (p: Path) =>
		p.length > 0 && p.every((i) => i === 0) ? times[p.length - 1] : undefined;
	function play(move: Move) {
		const result = addMove(tree, path, move);
		tree = result.tree;
		path = result.path;
	}

	const opponent = $derived(data.playerSide === 'white' ? g.black : g.white);
	const siteOf = (link: string) =>
		({ 'www.chess.com': 'Chess.com', 'lichess.org': 'Lichess' })[new URL(link).hostname] ??
		new URL(link).hostname;

	const day = (d: Date) =>
		d.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
	/** How one of the game's reviews went, in a few words. */
	function summary(r: (typeof data.reviews)[number]) {
		if (r.status === 'waiting') return reviewStuck ? 'Not analysed' : 'Being prepared';
		if (r.status === 'inbox') return 'Not finished';
		return r.notes === 0 ? 'No notes' : `${r.notes} note${r.notes === 1 ? '' : 's'}`;
	}

	const moveName = (p: number) =>
		p === 0 ? 'The game' : `${Math.ceil(p / 2)}${p % 2 ? '.' : '…'} ${g.moves[p - 1]}`;
	const causeLabel = (id: string | null) => CAUSES.find((c) => c.id === id)?.label;
	/** Your review's notes and critical moments, in the order played. */
	const reviewed = $derived.by(() => {
		const r = data.reviewed;
		if (!r) return [];
		const plies = new Set([...Object.keys(r.notes).map(Number), ...r.targets.map((t) => t.ply)]);
		return [...plies]
			.sort((a, b) => a - b)
			.map((p) => ({ ply: p, note: r.notes[p], target: r.targets.find((t) => t.ply === p) }));
	});
</script>

<svelte:head><title>{g.white} vs {g.black} · Blunderproof</title></svelte:head>

<!-- The players are beside the board; this names the page for screen readers. -->
<h1 class="sr-only">Game against {opponent}</h1>

{#snippet player(side: 'white' | 'black')}
	<Player
		color={side}
		name={g[side]}
		elo={side === 'white' ? g.whiteElo : g.blackElo}
		clock={clocks && { seconds: clocks[side], running: clocks.running === side }}
	/>
{/snippet}

{#snippet head()}
	<div class="head">
		<p class="opening" title={data.opening?.eco}>{data.opening?.name}</p>
		<div class="controls">
			{#if data.review && data.review.status !== 'waiting'}
				<a
					class="button"
					class:primary={data.review.status !== 'reviewed'}
					href={resolve('/review/[id]', { id: data.review.id })}
				>
					{data.review.status === 'reviewed' ? 'Your review' : 'Review'}
				</a>
			{:else if data.review && !reviewStuck}
				<span role="status" class="muted">
					{reviewAnalysis?.status === 'done' ? 'Preparing review…' : 'Analysing for review…'}
				</span>
			{:else if data.searchers.length > 0}
				<form method="POST" action="?/review" use:enhance>
					<input type="hidden" name="engine" value={engineId ?? ''} />
					<button class="primary">Review</button>
				</form>
			{/if}
			<form method="POST" action="?/side" use:enhance>
				<input type="hidden" name="side" value={g.side === 'white' ? 'black' : 'white'} />
				<button class="icon" aria-label="Flip board" title="Flip board">
					<svg viewBox="0 0 24 24" aria-hidden="true">
						<path d="M7 4v16M7 4 3.5 7.5M7 4l3.5 3.5M17 20V4m0 16-3.5-3.5M17 20l3.5-3.5" />
					</svg>
				</button>
			</form>
			{#if g.link}
				<!-- eslint-disable svelte/no-navigation-without-resolve -- another site -->
				<a
					href={g.link}
					class="button icon"
					target="_blank"
					rel="noreferrer"
					title="View on {siteOf(g.link)}"
					aria-label="View on {siteOf(g.link)}"
				>
					<svg viewBox="0 0 24 24" aria-hidden="true">
						<path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" />
					</svg>
				</a>
				<!-- eslint-enable svelte/no-navigation-without-resolve -->
			{/if}
		</div>
		{#if form?.reviewError}<p class="error" role="alert">{form.reviewError}</p>{/if}
	</div>
{/snippet}

{#snippet reviews()}
	{#if data.reviews.length}
		<ul class="reviews" aria-label="Your reviews">
			{#each data.reviews as r (r.id)}
				{@const date = day(r.reviewedAt ?? r.addedAt)}
				<li>
					<span class="which">
						{#if r.status === 'waiting'}
							{date}
						{:else}
							<a href={resolve('/review/[id]', { id: r.id })}>{date}</a>
						{/if}
						<span class="muted">{summary(r)}</span>
					</span>
					<DeleteReview id={r.id} name="the review of {date}" />
				</li>
			{/each}
		</ul>
	{:else}
		<p class="muted">You haven’t reviewed this game yet.</p>
	{/if}
	{#if data.again}
		<form method="POST" action="?/again" use:enhance>
			<button>New Review</button>
		</form>
	{:else if !data.review || reviewStuck}
		{#if data.searchers.length > 0}
			<form method="POST" action="?/review" use:enhance>
				<input type="hidden" name="engine" value={engineId ?? ''} />
				<button>New Review</button>
			</form>
		{:else}
			<p class="muted"><a href={resolve('/settings')}>Install an engine</a> to review the game.</p>
		{/if}
	{/if}
{/snippet}

<Study
	top={head}
	{player}
	engines={data.engines}
	{tree}
	{path}
	onselect={(p: Path) => (path = p)}
	color={g.side}
	follow={mainLine}
	bind:tab
	onmove={play}
	bind:analysisOn={on}
	rememberAnalysis={false}
	{spent}
	{evaluation}
	{reviews}
	mark={on ? report.mark : undefined}
>
	{#snippet review()}
		<div class="analysis">
			<h3>This game</h3>
			{#if data.searchers.length === 0}
				<p class="muted">
					<a href={resolve('/settings')}>Install an engine</a> to analyse the game.
				</p>
			{:else}
				<div class="row" class:off={!on} inert={!on}>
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
				{#if on && current?.status === 'failed'}<p class="error" role="alert">
						{current.error}
					</p>{/if}
				{#if analyses.error}<p class="error" role="alert">{analyses.error}</p>{/if}
				<GameReport
					report={on && current?.evals.length ? report : undefined}
					loading={on && (current?.status === 'queued' || current?.status === 'running')}
					white={g.white}
					black={g.black}
					sans={g.moves}
					current={ply}
					onselect={(p: number) => (path = mainLine.slice(0, p))}
				/>
				{#if !on}
					<p class="muted ghost" aria-hidden="true">Stockfish, depth 20.</p>
				{:else if current}
					<p class="muted">{current.engineName}, depth {current.depth}.</p>
				{:else}
					<p class="muted">
						Analyse the game for a graph of who was winning, each move’s class and each side’s
						accuracy.
					</p>
				{/if}
				{#if on && reviewed.length}
					<h3>Your review</h3>
					<ul class="reviewed">
						{#each reviewed as r (r.ply)}
							<li class:here={ply === r.ply}>
								<button class="link" onclick={() => (path = mainLine.slice(0, r.ply))}>
									{moveName(r.ply)}
								</button>
								{#if r.target}
									<span class="verdict {r.target.class}">
										{r.target.kind === 'missed' ? 'missed chance' : r.target.class}
									</span>{#if causeLabel(r.target.cause)}<span class="cause">
											{` · ${causeLabel(r.target.cause)}`}
										</span>{/if}
									{#if r.target.lesson}<p class="lesson">{r.target.lesson}</p>{/if}
								{/if}
								{#if r.note}<p class="note">{r.note}</p>{/if}
							</li>
						{/each}
					</ul>
				{/if}
			{/if}
		</div>
	{/snippet}
</Study>

<style>
	.head {
		flex: 1;
		min-width: 0;
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-1) var(--space-4);
	}
	.opening {
		flex: 1 1 8rem;
		min-width: 0;
		margin: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		font-size: var(--text-s);
		color: var(--fg-muted);
	}
	.controls {
		display: flex;
		align-items: center;
		gap: var(--space-2);
	}
	.head .error {
		flex-basis: 100%;
		margin: 0;
		white-space: normal;
		font-size: var(--text-s);
	}
	.icon {
		display: grid;
		place-items: center;
		height: 1.75rem;
		padding: 0 var(--space-2);
	}
	.icon svg {
		width: 1rem;
		height: 1rem;
		fill: none;
		stroke: currentColor;
		stroke-width: 1.8;
		stroke-linecap: round;
		stroke-linejoin: round;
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
	h3 {
		margin: 0;
		font-size: var(--text-m);
	}
	p + h3 {
		margin-top: var(--space-3);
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
	/* Readable, but not for use while analysis is off. */
	.row.off {
		filter: grayscale(1);
		opacity: 0.5;
	}
	/* Rows across the whole panel, as in the lists of games and reviews. */
	.reviews {
		margin: calc(-1 * var(--space-4)) calc(-1 * var(--space-4)) 0;
		padding: 0;
		list-style: none;
	}
	/* The whole row opens the review, but for its buttons. */
	.reviews li {
		position: relative;
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-2);
		padding: var(--space-3) var(--space-4);
		border-bottom: 1px solid var(--border);
	}
	.reviews li:hover {
		background: var(--bg-raised);
	}
	.which {
		display: grid;
		gap: 2px;
	}
	.which a {
		color: var(--fg);
		text-decoration: none;
	}
	.which a::after {
		content: '';
		position: absolute;
		inset: 0;
	}
	.reviews :global(form) {
		position: relative;
		z-index: 1;
	}
	.reviewed {
		margin: 0;
		padding: 0;
		list-style: none;
		display: grid;
		gap: var(--space-2);
	}
	.reviewed li {
		padding-left: var(--space-2);
		border-left: 2px solid transparent;
	}
	.reviewed li.here {
		border-left-color: var(--accent);
	}
	.reviewed button {
		margin-right: var(--space-2);
	}
	.cause {
		color: var(--fg-muted);
	}
	.lesson {
		font-weight: 600;
	}
	.note {
		font-family: ui-serif, Georgia, serif;
		color: var(--fg-muted);
	}
	.row select {
		flex: 1 1 8rem;
		min-width: 0;
	}
	/* The panel's padding is less there. */
	@media (max-width: 760px) {
		.reviews {
			margin: calc(-1 * var(--space-3)) calc(-1 * var(--space-3)) 0;
		}
		.reviews li {
			padding-inline: var(--space-3);
		}
	}
</style>
