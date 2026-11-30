<script lang="ts">
	import { resolve } from '$app/paths';
	import Line from '#lib/components/Line.svelte';
	import San from '#lib/components/San.svelte';
	import Study from '#lib/components/Study.svelte';
	import { branchBefore, lineStarts, planLines, yourTurn } from '#lib/lines.js';
	import { Rating, type Grade } from '#lib/srs.js';
	import { nodeAt, positionAt, positionKey, sansAt, type MoveNode, type Path } from '#lib/tree.js';
	import { makeSan, parseSan } from 'chessops/san';
	import type { Move } from 'chessops/types';
	import { untrack } from 'svelte';
	import { SvelteSet } from 'svelte/reactivity';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const OPPONENT_DELAY_MS = 500;

	// The plan is fixed for the session; data only changes on navigation, which remounts the page.
	const { tree, color } = untrack(() => data.deck);
	const from = untrack(() => data.from);
	const due = untrack(() => (data.due.length ? new Set(data.due) : undefined));
	const lines = planLines(tree, color, from, due);
	const starts = lineStarts(lines, from);

	interface Leg {
		line: number;
		start: Path;
		retry: boolean;
	}
	interface Miss {
		line: number;
		path: Path;
		played: string;
	}

	let legs = $state<Leg[]>(lines.map((_, i) => ({ line: i, start: starts[i], retry: false })));
	let leg = $state(0);
	let cur = $state<Path>(starts[0] ?? from);
	/** Every position reached this session, as path keys: the move list shows only these. */
	const seen = new SvelteSet<string>();
	/** Your latest wrong move in this position, while you try again. */
	let played = $state<string>();
	/** Whether you asked to see the book move after a miss. */
	let revealed = $state(false);
	let showNotes = $state(false);
	/** The position on the board while looking back; null follows play. */
	let view = $state<Path | null>(null);
	let misses = $state<Miss[]>([]);
	let saveError = $state(false);
	let retriesQueued = $state(false);
	// Each card is reviewed at most once per session, e.g. when lines transpose.
	const reviewed: string[] = [];

	const current = $derived<Leg | undefined>(legs[leg]);
	const end = $derived(current ? lines[current.line] : []);
	const position = $derived(positionAt(tree, cur));
	const atEnd = $derived(cur.length >= end.length);
	const mine = $derived(yourTurn(cur, color));
	const expected = $derived(atEnd ? undefined : nodeAt(tree, cur).children[end[cur.length]]);
	const atBranch = $derived(leg > 0 && current && cur.join() === current.start.join());
	const hint = $derived(
		revealed && expected ? parseSan(position.pos, expected.san) : (undefined as Move | undefined)
	);
	const live = $derived(view === null);
	const shownPath = $derived(view ?? cur);
	const shownMove = $derived(
		shownPath.length > 0 ? (nodeAt(tree, shownPath) as MoveNode) : undefined
	);
	const hasNotes = (node?: MoveNode) => Boolean(node?.comment || node?.shapes?.length);
	const side = (white: boolean) => (white ? 'White' : 'Black');
	const opponent = side(color === 'black');

	/** Moves play on to `path`, adding it to the move list. */
	function go(path: Path) {
		for (let n = 0; n <= path.length; n++) seen.add(path.slice(0, n).join(','));
		cur = path;
	}
	go(starts[0] ?? from);

	const visible = (path: Path) => seen.has(path.join(','));
	const select = (path: Path) => (view = path.join(',') === cur.join(',') ? null : path);

	// The opponent replies on their own after a short pause, unless you're looking back.
	$effect(() => {
		if (!current || atEnd || mine || !live) return;
		const next = [...cur, end[cur.length]];
		const timer = setTimeout(() => go(next), OPPONENT_DELAY_MS);
		return () => clearTimeout(timer);
	});

	function review(key: string, rating: Grade) {
		if (!due?.has(key) || reviewed.includes(key)) return;
		reviewed.push(key);
		fetch(`/decks/${data.deck.id}/review`, {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify({ key, rating })
		})
			.then((res) => {
				if (!res.ok) saveError = true;
			})
			.catch(() => (saveError = true));
	}

	function onmove(move: Move) {
		if (!expected || !current) return;
		const san = makeSan(position.pos, move);
		const key = positionKey(position.pos);
		if (san === expected.san) {
			if (!played) review(key, Rating.Good);
			played = undefined;
			revealed = false;
			go([...cur, end[cur.length]]);
			return;
		}
		if (!played) {
			review(key, Rating.Again);
			if (!current.retry) misses.push({ line: current.line, path: cur, played: san });
		}
		played = san;
	}

	function nextLine() {
		leg++;
		if (leg >= legs.length && !retriesQueued) {
			// Go over each missed line once more, from the last branch before its first miss.
			retriesQueued = true;
			const firstMisses = misses.filter((m, i) => misses.findIndex((o) => o.line === m.line) === i);
			for (const m of firstMisses) {
				legs.push({ line: m.line, start: branchBefore(tree, color, m.path, from), retry: true });
			}
		}
		if (leg < legs.length) go(legs[leg].start);
		played = undefined;
		revealed = false;
		view = null;
	}

	function onkeydown(e: KeyboardEvent) {
		if (current && e.key === 'Enter' && atEnd && live) {
			e.preventDefault();
			nextLine();
		}
	}
</script>

<svelte:window {onkeydown} />

<div class="head">
	<h1>{data.deck.name}</h1>
	<p class="meta">
		<span>
			Play through lines{#if from.length > 0}
				from <San san={sansAt(tree, from).at(-1)!} />{/if}
		</span>
		{#if current}
			<span class="count">
				{current.retry ? 'Going over a miss again' : `Line ${current.line + 1} of ${lines.length}`}
			</span>
		{/if}
		{#if !due && lines.length > 0}<span>Nothing is due, so every line is played.</span>{/if}
	</p>
</div>

{#if current}
	<div class="page">
		<Study
			{tree}
			path={shownPath}
			onselect={select}
			{color}
			{visible}
			follow={cur}
			comments={false}
			empty=""
			hint={live ? hint : undefined}
			shapes={showNotes ? shownMove?.shapes : []}
			onmove={live && mine && !atEnd ? onmove : undefined}
		>
			{#snippet caption()}{side(shownPath.length % 2 === 0)} to play.{/snippet}
		</Study>

		<div class="text" aria-live="polite">
			{#if atBranch && !atEnd}
				<p class="note">Back to where the lines branch.</p>
			{/if}

			{#if !live}
				<p class="prompt muted">
					{#if shownMove}Looking back at <San san={shownMove.san} />.
					{:else}Looking back at the starting position.{/if}
					Press → or
					<button class="link" onclick={() => (view = null)}>return to the game</button>.
				</p>
			{:else if played && expected}
				<p class="verdict wrong" role="status">
					<San san={played} /> isn’t the book move. Try again.
				</p>
				{#if revealed}
					<p>The book move is <strong><San san={expected.san} /></strong>.</p>
				{:else}
					<div><button onclick={() => (revealed = true)}>Show the book move</button></div>
				{/if}
			{:else if atEnd}
				<p class="verdict" role="status">End of the line.</p>
			{:else if mine}
				<p class="prompt">Your move.</p>
			{:else}
				<p class="prompt muted">{opponent} is replying…</p>
			{/if}

			<div class="notes">
				<button class="link" onclick={() => (showNotes = !showNotes)} aria-pressed={showNotes}>
					{showNotes ? 'Hide notes' : 'Show notes'}
				</button>
				{#if showNotes}
					{#if shownMove?.comment}
						<p class="comment"><San san={shownMove.san} />: {shownMove.comment}</p>
					{:else if !hasNotes(shownMove)}
						<p class="muted">No note on this move.</p>
					{/if}
					{#if live && revealed && expected?.comment}
						<p class="comment"><San san={expected.san} />: {expected.comment}</p>
					{/if}
				{/if}
			</div>

			{#if saveError}
				<p class="error" role="alert">Some reviews weren’t saved. Check the connection.</p>
			{/if}

			{#if atEnd}
				<div>
					<button class="primary" onclick={nextLine}>
						{leg + 1 < legs.length || (misses.length > 0 && !retriesQueued)
							? 'Next line'
							: 'Finish'}
					</button>
					<span class="muted hint">or press Enter</span>
				</div>
			{/if}
		</div>
	</div>
{:else}
	<div class="done">
		{#if lines.length === 0}
			<p>There are no lines to play here yet. Add your moves and the replies you expect first.</p>
		{:else}
			<p>
				Played {lines.length} line{lines.length === 1 ? '' : 's'} with
				{misses.length === 0
					? 'no misses.'
					: `${misses.length} miss${misses.length === 1 ? '' : 'es'}:`}
			</p>
			{#if misses.length > 0}
				<ul class="misses">
					{#each misses as m, i (i)}
						{@const book = nodeAt(tree, m.path).children[lines[m.line][m.path.length]]}
						<li>
							<Line sans={[...sansAt(tree, m.path), book.san]} strong={m.path.length} />
							<span class="muted">You played <San san={m.played} />.</span>
						</li>
					{/each}
				</ul>
			{/if}
		{/if}
		<p class="links">
			<a href={resolve('/decks/[id]', { id: data.deck.id })}>Back to the deck</a>
		</p>
	</div>
{/if}

<style>
	.head {
		margin-bottom: var(--space-8);
	}
	h1 {
		margin: 0;
	}
	.meta {
		margin: var(--space-1) 0 0;
		color: var(--pencil);
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-1) var(--space-4);
	}
	.count {
		font-variant-numeric: tabular-nums;
	}
	/* Board and moves on the left, what's happening and the notes on the right. */
	.page {
		display: grid;
		grid-template-columns: auto minmax(0, 1fr);
		gap: var(--space-8);
		align-items: start;
	}
	.text {
		display: grid;
		gap: var(--space-4);
		align-content: start;
		max-width: var(--measure);
	}
	.text p {
		margin: 0;
	}
	.note {
		color: var(--pencil);
		font-style: italic;
	}
	.prompt,
	.verdict {
		font-size: var(--text-l);
	}
	.verdict {
		font-weight: 600;
	}
	.verdict.wrong {
		color: var(--red-pencil);
	}
	.comment {
		font-style: italic;
	}
	.comment :global(.san) {
		font-style: normal;
		font-weight: 650;
	}
	.hint {
		font-size: var(--text-s);
		margin-left: var(--space-2);
	}
	.notes {
		display: grid;
		gap: var(--space-2);
		justify-items: start;
	}
	.done {
		max-width: var(--measure);
	}
	.misses {
		padding-left: var(--space-6);
		display: grid;
		gap: var(--space-2);
	}
	.links {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-6);
	}
	@media (max-width: 1100px) {
		.page {
			grid-template-columns: minmax(0, 1fr);
		}
	}
</style>
