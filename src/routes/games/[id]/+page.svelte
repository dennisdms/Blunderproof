<script lang="ts">
	import { enhance } from '$app/forms';
	import type { Move } from 'chessops/types';
	import Study from '#lib/components/Study.svelte';
	import { formatTimeControl, gameTree } from '#lib/games.js';
	import type { Tab } from '#lib/study.js';
	import { resolve } from '$app/paths';
	import { GameAnalyses } from '#lib/game-analysis.svelte.js';
	import { gameAccuracy } from '#lib/review.js';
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
>
	{#snippet caption()}
		{path.length === 0
			? 'Start of the game.'
			: path.length > g.moves.length || path.some((i) => i !== 0)
				? 'Exploring a side line.'
				: `Move ${Math.ceil(path.length / 2)} of ${Math.ceil(g.moves.length / 2)}.`}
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
			<label>
				Seen as
				<select name="side" value={g.side} onchange={(e) => e.currentTarget.form?.requestSubmit()}>
					<option value="white">White</option>
					<option value="black">Black</option>
				</select>
			</label>
			<noscript><button>Save</button></noscript>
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
		gap: var(--space-3);
		font-size: var(--text-s);
		color: var(--fg-muted);
	}
	label {
		font-size: var(--text-s);
		color: var(--fg-muted);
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
