<script lang="ts">
	import { enhance } from '$app/forms';
	import type { Move } from 'chessops/types';
	import Study from '#lib/components/Study.svelte';
	import { formatTimeControl, gameTree } from '#lib/games.js';
	import type { Tab } from '#lib/study.js';
	import { addMove, type Path, type Tree } from '#lib/tree.js';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const g = $derived(data.game);
	// The game's moves; moves played on the board are explored as side lines, not saved.
	let tree = $derived<Tree>(gameTree(data.game.moves));
	let path = $state<Path>([]);
	let tab = $state<Tab>('moves');
	/** The game's own moves, for Forward to follow back into the game. */
	const mainLine = $derived(g.moves.map(() => 0));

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
</style>
