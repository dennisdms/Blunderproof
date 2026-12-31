<script lang="ts">
	import { resolve } from '$app/paths';
	import type { Chess } from 'chessops/chess';
	import { parseSan } from 'chessops/san';
	import type { Color, Move } from 'chessops/types';
	import { lookUpBook, type BookPosition } from '#lib/book.js';
	import Back from '#lib/components/Back.svelte';
	import OpeningsTab from '#lib/components/OpeningsTab.svelte';
	import Study from '#lib/components/Study.svelte';
	import type { StudyTab, Tab } from '#lib/study.js';
	import { asLeft } from '#lib/trail.svelte.js';
	import { addMove, emptyTree, positionAt, sansAt, type Path, type Tree } from '#lib/tree.js';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	let tree = $state.raw<Tree>(emptyTree());
	let path = $state.raw<Path>([]);
	let color = $state<Color>('white');
	let tab = $state<Tab>('moves');

	// Coming back to the board is to the moves you left on it.
	asLeft(
		'analysis',
		() => ({ tree, path, color, tab }),
		(left) => ({ tree, path, color, tab } = left)
	);

	const pos = $derived(positionAt(tree, path).pos);

	/**
	 * What the openings list knows, with the position it's about: the last one stays until the next
	 * is in, so the tab doesn't flicker.
	 */
	let known = $state.raw<{ path: Path; pos: Chess; book: BookPosition }>();
	let failed = $state<string>();
	$effect(() => {
		if (tab !== 'openings') return;
		const at = { path, pos };
		const sans = sansAt(tree, path);
		let left = false;
		void (async () => {
			try {
				const book = await lookUpBook(sans);
				if (left) return;
				known = { ...at, book };
				failed = undefined;
			} catch (e) {
				if (!left) failed = (e as Error).message;
			}
		})();
		return () => (left = true);
	});

	function play(move: Move) {
		const result = addMove(tree, path, move);
		tree = result.tree;
		path = result.path;
	}
	function playSan(san: string) {
		// Not while the moves shown are still those of the position before.
		const move = known?.path === path && parseSan(pos, san);
		if (move) play(move);
	}

	/** The opening move under the pointer. It belongs to the position it was shown in. */
	let hovered = $state.raw<{ path: Path; move?: Move }>();
	const sketch = $derived(tab === 'openings' && hovered?.path === path ? hovered.move : undefined);

	const tabs: StudyTab[] = [
		{ id: 'moves', label: 'Moves' },
		{ id: 'analysis', label: 'Analysis' },
		{ id: 'openings', label: 'Openings', content: openings }
	];
</script>

<svelte:head><title>Analysis board · Blunderproof</title></svelte:head>

{#snippet head()}
	<div class="head">
		<Back href={resolve('/tools')} label="Tools" />
		<h2>Analysis board</h2>
		<button
			class="flip"
			aria-label="Flip board"
			title="Flip board"
			onclick={() => (color = color === 'white' ? 'black' : 'white')}
		>
			<svg viewBox="0 0 24 24" aria-hidden="true">
				<path d="M7 4v16M7 4 3.5 7.5M7 4l3.5 3.5M17 20V4m0 16-3.5-3.5M17 20l3.5-3.5" />
			</svg>
		</button>
	</div>
{/snippet}

{#snippet openings()}
	{#if failed}
		<p class="error" role="alert">{failed}</p>
	{:else if known}
		{@const { path: from, pos, book } = known}
		<OpeningsTab
			{pos}
			{color}
			opening={book.opening}
			moves={book.moves}
			onplay={playSan}
			onpreview={(san?: string) =>
				(hovered = { path: from, move: san ? parseSan(pos, san) : undefined })}
		/>
	{/if}
{/snippet}

<Study
	top={head}
	engines={data.engines}
	{tree}
	{path}
	onselect={(p: Path) => (path = p)}
	{color}
	{tabs}
	bind:tab
	empty="Play a move on the board."
	{sketch}
	onmove={play}
/>

<style>
	.head {
		flex: 1;
		display: flex;
		align-items: center;
		gap: var(--space-3);
		min-width: 0;
	}
	h2 {
		margin: 0;
		font-size: var(--text-l);
		color: var(--fg);
	}
	.flip {
		display: grid;
		place-items: center;
		width: var(--tap);
		height: var(--tap);
		margin-left: auto;
		padding: 0;
		border: none;
		border-radius: var(--radius-m);
		background: none;
		color: var(--fg-muted);
	}
	.flip:hover:not(:disabled) {
		background: var(--bg-raised);
		color: var(--fg);
	}
	svg {
		width: 1.125rem;
		height: 1.125rem;
		fill: none;
		stroke: currentColor;
		stroke-width: 1.8;
		stroke-linecap: round;
		stroke-linejoin: round;
	}
</style>
