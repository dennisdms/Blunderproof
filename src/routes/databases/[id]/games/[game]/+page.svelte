<script lang="ts">
	import { enhance } from '$app/forms';
	import { invalidateAll } from '$app/navigation';
	import type { Move } from 'chessops/types';
	import { onMount, untrack } from 'svelte';
	import { resolve } from '$app/paths';
	import Back from '#lib/components/Back.svelte';
	import DeleteReview from '#lib/components/DeleteReview.svelte';
	import Player from '#lib/components/Player.svelte';
	import GameReport from '#lib/components/GameReport.svelte';
	import Study from '#lib/components/Study.svelte';
	import { GameAnalyses } from '#lib/game-analysis.svelte.js';
	import { clocksAt, gameTree, moveTimes, replay } from '#lib/games.js';
	import { describeNotes } from '#lib/notes.js';
	import { gameReport } from '#lib/game-report.js';
	import { commonPrefix } from '#lib/lines.js';
	import { databaseHref } from '#lib/place.js';
	import type { StudyTab, Tab } from '#lib/study.js';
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
	/** The engine picked in the Analysis tab. */
	let picked = $state<string>();
	/** The one to analyse the game with: Maia can't, so then it's the usual one. */
	const engineId = $derived(data.searchers.find((e) => e.id === picked)?.id ?? data.engine);
	/** The analysis with that engine. */
	const current = $derived(analyses.find(engineId));
	// Turning analysis on analyses the game too, unless it already is with that engine. Only then, or
	// when the engine or game changes: one that's cancelled or fails doesn't start over by itself.
	$effect(() => {
		void data.game.id;
		if (!on || !engineId) return;
		const id = engineId;
		untrack(() => {
			if (!current || current.status === 'failed') void analyses.start(id);
		});
	});
	const analysed = $derived(Math.max(0, (current?.evals.length ?? 0) - 1));

	const replayed = $derived(replay(g.moves));
	const report = $derived(gameReport(replayed.ucis, current?.evals ?? [], data.bookPlies));

	/** The position on the board as a ply of the game, or undefined in a side line. */
	const ply = $derived(
		path.length <= g.moves.length && path.every((i) => i === 0) ? path.length : undefined
	);
	const evaluation = $derived(on ? report.evaluation(ply) : undefined);

	/** Each side's clock at the position on the board, or where a side line left the game. */
	const clocks = $derived(clocksAt(g.clocks, g.timeControl, commonPrefix(path, mainLine).length));
	/** How long each of the game's moves took. */
	const times = $derived(moveTimes(g.clocks, g.timeControl));
	const spent = (p: Path) =>
		p.length > 0 && p.every((i) => i === 0) ? times[p.length - 1] : undefined;
	function play(move: Move) {
		const result = addMove(tree, path, move);
		tree = result.tree;
		path = result.path;
	}

	const tabs = $derived<StudyTab[]>([
		{ id: 'moves', label: 'Moves' },
		{ id: 'analysis', label: 'Analysis', content: gameAnalysis },
		{ id: 'review', label: 'Review', content: reviews }
	]);

	const opponent = $derived(data.playerSide === 'white' ? g.black : g.white);
	const siteOf = (link: string) =>
		({ 'www.chess.com': 'Chess.com', 'lichess.org': 'Lichess' })[new URL(link).hostname] ??
		new URL(link).hostname;

	/** The database, at this game's row if you came from there. */
	// svelte-ignore state_referenced_locally
	let back = $state<string>(resolve('/databases/[id]', { id: data.database.id }));
	onMount(() => (back = databaseHref(data.database.id, data.game.id)));

	const day = (d: Date) =>
		d.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
	/** How one of the game's reviews went, in a few words. */
	function summary(r: (typeof data.reviews)[number]) {
		if (r.status === 'waiting') {
			if (reviewStuck) return 'Not analysed';
			return reviewAnalysis?.status === 'done' ? 'Preparing review…' : 'Analysing for review…';
		}
		if (r.status === 'inbox') return 'Not finished';
		return describeNotes(r);
	}
</script>

<svelte:head><title>{g.white} vs {g.black} · Blunderproof</title></svelte:head>

<!-- The players are beside the board; this names the page for screen readers. -->
<h1 class="sr-only">Game against {opponent}</h1>

{#snippet player(side: 'white' | 'black')}
	<Player
		color={side}
		name={g[side]}
		elo={side === 'white' ? g.whiteElo : g.blackElo}
		clock={clocks && {
			seconds: clocks[side],
			running: ply !== undefined && clocks.running === side
		}}
		lead={side === g.side ? undefined : lead}
		tools={side === g.side ? tools : undefined}
	/>
{/snippet}

<!-- In the bar over the board, so it takes no room of its own. -->
{#snippet lead()}
	<Back href={back} label={data.database.name} />
{/snippet}

{#snippet opening()}
	<p>{data.opening?.name}</p>
{/snippet}

{#snippet tools()}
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
{/snippet}

{#snippet reviews()}
	{#if form?.reviewError}<p class="error" role="alert">{form.reviewError}</p>{/if}
	{#if data.reviews.length}
		<ul class="reviews" aria-label="Your reviews">
			{#each data.reviews as r (r.id)}
				{@const date = day(r.reviewedAt ?? r.addedAt)}
				<li>
					<span class="which">
						{#if r.status === 'waiting'}
							{date}
						{:else}
							<a
								href={r.status === 'reviewed'
									? resolve('/review/[id]/finished', { id: r.id })
									: resolve('/review/[id]', { id: r.id })}
							>
								{date}
							</a>
						{/if}
						<span class="muted" role={r.status === 'waiting' ? 'status' : undefined}>
							{summary(r)}
						</span>
					</span>
					<DeleteReview id={r.id} name="the review of {date}" />
				</li>
			{/each}
		</ul>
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

{#snippet gameAnalysis()}
	<div class="analysis">
		<h3>This game</h3>
		{#if data.searchers.length === 0}
			<p class="muted">
				<a href={resolve('/settings')}>Install an engine</a> to analyse the game.
			</p>
		{:else}
			{#if on && (current?.status === 'queued' || current?.status === 'running')}
				<div class="row">
					<span role="status" class="muted">
						{current.status === 'queued'
							? 'Waiting for the engine…'
							: `Analysing move ${analysed} of ${g.moves.length}…`}
					</span>
					<button onclick={() => analyses.cancel(current.engineId)}>Cancel</button>
				</div>
			{/if}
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
			{#if !on && !current}
				<p class="muted">
					Turn on Analysis for a graph of who was winning, each move’s class and each side’s
					accuracy.
				</p>
			{/if}
		{/if}
	</div>
{/snippet}

<Study
	heading={data.opening ? opening : undefined}
	{tabs}
	{player}
	engines={data.engines}
	bind:engineId={picked}
	defaultEngine={data.engine}
	{tree}
	{path}
	onselect={(p: Path) => (path = p)}
	color={g.side}
	follow={mainLine}
	game
	bind:tab
	onmove={play}
	bind:analysisOn={on}
	rememberAnalysis={false}
	{spent}
	{evaluation}
	mark={on ? report.mark : undefined}
/>

<style>
	h3 {
		margin: 0;
		font-size: var(--text-m);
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
	/* Rows across the whole panel, as in the lists of games and reviews. */
	.reviews {
		margin: calc(-1 * var(--space-2)) calc(-1 * var(--space-2)) 0;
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
		padding: var(--space-3) var(--space-2);
		border-radius: var(--radius-m);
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
</style>
