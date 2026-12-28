<script lang="ts">
	import { formatClock } from '#lib/games.js';
	import type { Color } from 'chessops/types';
	import type { NoteKind } from '#lib/notes.js';
	import { CLASSES } from '#lib/review.js';
	import type { MoveNode, Path, Tree } from '#lib/tree.js';
	import San from './San.svelte';

	interface Props {
		tree: Tree;
		current: Path;
		color: Color;
		onselect: (path: Path) => void;
		/** Limits the moves shown, e.g. to those already played while practicing. */
		visible?: (path: Path) => boolean;
		/** Shows comments inline after their moves. */
		comments?: boolean;
		/**
		 * The kinds of note a move has, shown as icons when comments aren't inline; without, a move's
		 * comment is its note. One on the whole game (`[]`) puts a way back to the start first.
		 */
		noted?: (path: Path) => NoteKind[];
		/** Shown while there are no moves. */
		empty?: string;
		/** A mark after a move, like its class in a game review. */
		mark?: (path: Path) => { id: string; label: string; symbol: string } | undefined;
		/** How long a move took, in seconds, shown at the end of its row like on a chess site. */
		spent?: (path: Path) => number | undefined;
	}

	let {
		tree,
		current,
		color,
		onselect,
		visible = () => true,
		comments = true,
		noted,
		empty = 'No moves yet. Play the first move on the board.',
		mark,
		spent
	}: Props = $props();

	/** Children that are shown, with their index in the tree; the first one is drawn as the main line. */
	const shownChildren = (node: Tree | MoveNode, path: Path) =>
		node.children.flatMap((child, i) => (visible([...path, i]) ? [{ child, i }] : []));

	interface Ply {
		node: MoveNode;
		path: Path;
		main: boolean;
	}
	/** The main line, a move number per row; variations and comments break it up. */
	type Row =
		| { kind: 'moves'; number: number; white?: Ply; black?: Ply }
		| { kind: 'variations'; ply: number; path: Path; shown: { child: MoveNode; i: number }[] }
		| { kind: 'comment'; text: string };

	const rows = $derived.by(() => {
		const rows: Row[] = [];
		let row: Extract<Row, { kind: 'moves' }> | undefined;
		let node: Tree | MoveNode = tree;
		let path: Path = [];
		for (let ply = 0; ; ply++) {
			const shown = shownChildren(node, path);
			if (shown.length === 0) break;
			const [main, ...variations] = shown;
			const at: Ply = { node: main.child, path: [...path, main.i], main: main.i === 0 };
			if (ply % 2 === 0 || !row) {
				row = { kind: 'moves', number: Math.floor(ply / 2) + 1 };
				rows.push(row);
			}
			row[ply % 2 === 0 ? 'white' : 'black'] = at;
			if (variations.length > 0) {
				rows.push({ kind: 'variations', ply, path, shown: variations });
				row = undefined;
			}
			if (comments && main.child.comment) {
				rows.push({ kind: 'comment', text: main.child.comment });
				row = undefined;
			}
			node = main.child;
			path = at.path;
		}
		return rows;
	});

	/** The longest a move took, which fills a time bar. */
	const longest = $derived(
		Math.max(
			1,
			...rows.flatMap((r) =>
				r.kind === 'moves' ? [r.white, r.black].map((at) => (at && spent?.(at.path)) || 0) : []
			)
		)
	);
	const formatSpent = (s: number) =>
		s < 60 ? `${Math.round(s * 10) / 10}s` : formatClock(Math.round(s));

	const notesOn = (node: MoveNode, path: Path): NoteKind[] =>
		comments ? [] : noted ? noted(path) : node.comment ? ['own'] : [];
	const noteTitle = (kinds: NoteKind[]) =>
		kinds.length === 2
			? 'Has your note and one with the engine'
			: kinds[0] === 'engine'
				? 'Has a note with the engine'
				: 'Has a note';
	const startNotes = $derived(noted?.([]) ?? []);

	const currentKey = $derived(current.join(','));
	const turnAt = (ply: number): Color => (ply % 2 === 0 ? 'white' : 'black');
</script>

<!--
	The main line as a table, a row per move number. Variations sit between the rows, set like a
	chess book: indented, in regular weight, comments in italic. Your own non-main moves are dimmed
	because they aren't drilled.
-->

<!-- Your own note is an outline; one written with the engine is filled. -->
{#snippet noteIcons(kinds: NoteKind[])}
	{#each kinds as kind (kind)}
		<svg class="note-icon {kind}" viewBox="0 0 24 24" aria-hidden="true">
			<path d="M5 4h14v11l-5 5H5z" />
			<path class="lines" d="M19 15h-5v5M9 9h6M9 13h3" />
		</svg>
	{/each}
{/snippet}

{#snippet button(node: MoveNode, path: Path, ply: number, main: boolean)}
	{@const kinds = notesOn(node, path)}
	{@const drawn = !comments && kinds.length === 0 && Boolean(node.shapes?.length)}
	<button
		type="button"
		class="move"
		class:current={path.join(',') === currentKey}
		class:undrilled={!main && turnAt(ply) === color}
		class:noted={kinds.length > 0}
		class:drawn
		data-san={node.san}
		aria-label={node.san}
		aria-current={path.join(',') === currentKey ? 'step' : undefined}
		title={!main && turnAt(ply) === color
			? 'Alternative: kept, but not drilled'
			: kinds.length
				? noteTitle(kinds)
				: drawn
					? 'Has arrows or highlights'
					: undefined}
		onclick={() => onselect(path)}
	>
		<San san={node.san} />
		{#if mark?.(path)}
			{@const m = mark(path)!}
			<span
				class="mark {m.id}"
				class:class-icon={CLASSES.some((c) => c.id === m.id)}
				title={m.label}
				aria-label={m.label}
			>
				{m.symbol}
			</span>
		{/if}
		{@render noteIcons(kinds)}
	</button>
{/snippet}

{#snippet move(node: MoveNode, path: Path, ply: number, number: boolean, main: boolean)}
	<span class="ply">
		{#if ply % 2 === 0}<span class="num">{ply / 2 + 1}.</span>
		{:else if number}<span class="num">{(ply + 1) / 2}…</span>{/if}{@render button(
			node,
			path,
			ply,
			main
		)}
	</span>
	{#if comments && node.comment}<span class="comment">{node.comment}</span>{/if}
{/snippet}

{#snippet line(node: Tree | MoveNode, path: Path, ply: number, number: boolean)}
	{@const shown = shownChildren(node, path)}
	{#if shown.length > 0}
		{@const [main, ...variations] = shown}
		{@const hasComment = (n: MoveNode) => comments && Boolean(n.comment)}
		{@render move(main.child, [...path, main.i], ply, number, main.i === 0)}
		{#each variations as v (v.i)}
			<div class="variation">
				{@render move(v.child, [...path, v.i], ply, true, v.i === 0)}
				{@render line(v.child, [...path, v.i], ply + 1, hasComment(v.child))}
			</div>
		{/each}
		{@render line(
			main.child,
			[...path, main.i],
			ply + 1,
			variations.length > 0 || hasComment(main.child)
		)}
	{/if}
{/snippet}

<div class="moves">
	{#if startNotes.length}
		<button
			type="button"
			class="move start"
			class:current={current.length === 0}
			aria-label="Start"
			title={noteTitle(startNotes)}
			onclick={() => onselect([])}
		>
			Start {@render noteIcons(startNotes)}
		</button>
	{/if}
	{#if shownChildren(tree, []).length === 0}
		{#if empty}<p class="empty">{empty}</p>{/if}
	{:else}
		{#each rows as row, r (r)}
			{#if row.kind === 'moves'}
				<div class="row" class:even={row.number % 2 === 0} class:timed={spent}>
					<span class="num">{row.number}.</span>
					{#each [row.white, row.black] as at, side (side)}
						<span class="cell">
							{#if at}{@render button(at.node, at.path, (row.number - 1) * 2 + side, at.main)}
							{:else if side === 0}<span class="gap">…</span>{/if}
						</span>
					{/each}
					{#if spent}
						<span class="times">
							{#each [row.white, row.black] as at, side (side)}
								{@const s = at && spent(at.path)}
								<span class="time" class:black={side === 1}>
									{#if s !== undefined}
										<span class="bar" style:width="{(s / longest) * 100}%"></span>
										<span class="secs">{formatSpent(s)}</span>
									{/if}
								</span>
							{/each}
						</span>
					{/if}
				</div>
			{:else if row.kind === 'variations'}
				<div class="variations">
					{#each row.shown as v (v.i)}
						<div class="variation">
							{@render move(v.child, [...row.path, v.i], row.ply, true, v.i === 0)}
							{@render line(
								v.child,
								[...row.path, v.i],
								row.ply + 1,
								comments && Boolean(v.child.comment)
							)}
						</div>
					{/each}
				</div>
			{:else}
				<p class="comment main">{row.text}</p>
			{/if}
		{/each}
	{/if}
</div>

<style>
	.mark {
		margin-left: 0.3em;
	}
	/* A class's icon has its own size and color. */
	.mark:not(.class-icon) {
		font-size: var(--text-xs);
		color: var(--fg-faint);
	}
	.mark.flag:not(.class-icon) {
		color: var(--accent);
	}
	.moves {
		--row: 2.25rem;
		font-size: var(--text-m);
		line-height: 1.9;
	}
	@media (pointer: coarse), (max-width: 760px) {
		.moves {
			--row: var(--tap);
		}
	}
	.row {
		display: grid;
		grid-template-columns: 2.75em 7em 7em;
		align-items: center;
		min-height: var(--row);
		margin: 0 var(--space-1);
		border-radius: var(--radius);
		padding: 0 var(--space-1);
		font-weight: 600;
	}
	.row.timed {
		grid-template-columns: 2.5em minmax(5.25em, 7em) minmax(5.25em, 7em) minmax(3.5rem, 1fr);
	}
	/* Each side's time for the move, a bar and the seconds, stacked at the end of the row. */
	.times {
		display: grid;
		gap: 1px;
		padding-right: var(--space-1);
		font-size: var(--text-xs);
		font-weight: 400;
		line-height: 1.15;
		color: var(--fg-faint);
	}
	.time {
		display: grid;
		grid-template-columns: minmax(0, 4em) 3.25em;
		justify-content: end;
		align-items: center;
		gap: 0.4em;
	}
	.bar {
		justify-self: end;
		height: 3px;
		min-width: 1px;
		border-radius: 2px;
		background: var(--eval-white);
		opacity: 0.4;
	}
	.time.black .bar {
		background: var(--fg-faint);
	}
	.secs {
		text-align: right;
	}
	.row.even {
		background: color-mix(in srgb, var(--bg-deep) 40%, transparent);
	}
	.row .num {
		margin: 0;
		text-align: right;
		padding-right: 0.75em;
	}
	.row .move {
		display: inline-flex;
		align-items: center;
		min-height: calc(var(--row) - 4px);
		padding: 0 0.5em;
	}
	.gap {
		color: var(--fg-faint);
		font-weight: 400;
		padding: 0 0.45em;
	}
	/* Variations hang off the main line like nested blocks in code, with indent guides. */
	.variations {
		padding: var(--space-1) var(--space-3) var(--space-1) var(--space-6);
		color: var(--fg-muted);
	}
	.variation {
		line-height: 2;
		padding-left: var(--space-3);
		border-left: 1px solid var(--border-strong);
	}
	.variation .variation {
		margin-left: var(--space-2);
	}
	.comment.main {
		margin: 0;
		padding: var(--space-1) var(--space-3) var(--space-1) var(--space-6);
		line-height: 1.5;
	}
	.ply {
		white-space: nowrap;
	}
	.num {
		color: var(--fg-faint);
		font-weight: 400;
		margin-left: 0.35em;
		margin-right: 0.1em;
	}
	.move {
		display: inline-block;
		min-height: 0;
		font: inherit;
		border: none;
		background: none;
		padding: 0 0.3em;
		border-radius: var(--radius);
		color: inherit;
	}
	.move:hover:not(:disabled) {
		background: var(--bg-hover);
	}
	.move.current,
	.move.current:hover {
		background: var(--accent-wash);
		color: var(--accent);
	}
	/* A small dot marks moves with only arrows or highlights on the board. */
	.move.drawn::after {
		content: '';
		display: inline-block;
		width: 0.3em;
		height: 0.3em;
		margin-left: 0.15em;
		border-radius: 50%;
		background: var(--fg-muted);
		vertical-align: super;
	}
	/* Marks moves with a note when notes aren't shown inline. */
	.note-icon {
		flex: none;
		width: 0.8125rem;
		height: 0.8125rem;
		margin-left: 0.3em;
		vertical-align: -0.1em;
		fill: none;
		stroke: var(--fg-muted);
		stroke-width: 2;
		stroke-linecap: round;
		stroke-linejoin: round;
	}
	.note-icon.engine {
		fill: var(--accent);
		stroke: var(--accent);
	}
	/* With both, the second overlaps the first: there's little room beside a long move. */
	.note-icon.own + .engine {
		margin-left: -0.3rem;
	}
	.note-icon.engine .lines {
		stroke: var(--bg-panel);
	}
	/* Before the first move, when there's a note on the whole game. */
	.start {
		display: flex;
		align-items: center;
		min-height: var(--row);
		margin: 0 0 0 3.05em;
		color: var(--fg-muted);
	}
	.move.undrilled:not(.current) {
		color: var(--fg-faint);
	}
	.comment {
		font-family: var(--sans);
		font-style: italic;
		font-weight: 400;
		color: var(--fg-faint);
		margin: 0 0.3em;
	}
	.empty {
		font-family: var(--sans);
		color: var(--fg-muted);
		margin: 0;
		padding: var(--space-2) var(--space-4);
	}
</style>
