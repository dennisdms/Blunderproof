<script lang="ts">
	import { resolve } from '$app/paths';
	import Board from '#lib/components/Board.svelte';
	import Line from '#lib/components/Line.svelte';
	import San from '#lib/components/San.svelte';
	import { branchBefore, lineStarts, planLines, yourTurn } from '#lib/lines.js';
	import { Rating, type Grade } from '#lib/srs.js';
	import { nodeAt, positionAt, positionKey, sansAt, type MoveNode, type Path } from '#lib/tree.js';
	import { makeSan, parseSan } from 'chessops/san';
	import type { Move } from 'chessops/types';
	import { untrack } from 'svelte';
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
	/** Your latest wrong move in this position, while you try again. */
	let played = $state<string>();
	/** Whether you asked to see the book move after a miss. */
	let revealed = $state(false);
	let showNotes = $state(false);
	/** How many moves of the line are on the board while stepping back; null follows play. */
	let view = $state<number | null>(null);
	let misses = $state<Miss[]>([]);
	let redraw = $state(0);
	let saveError = $state(false);
	let retriesQueued = $state(false);
	// Each card is reviewed at most once per session, e.g. when lines transpose.
	const reviewed: string[] = [];

	const current = $derived<Leg | undefined>(legs[leg]);
	const end = $derived(current ? lines[current.line] : []);
	const position = $derived.by(() => {
		void redraw; // a fresh position puts back a wrong move the board already shows
		return positionAt(tree, cur);
	});
	const atEnd = $derived(cur.length >= end.length);
	const mine = $derived(yourTurn(cur, color));
	const expected = $derived(atEnd ? undefined : nodeAt(tree, cur).children[end[cur.length]]);
	const atBranch = $derived(leg > 0 && current && cur.join() === current.start.join());
	const hint = $derived(
		revealed && expected ? parseSan(position.pos, expected.san) : (undefined as Move | undefined)
	);
	const live = $derived(view === null);
	const shownPath = $derived(view === null ? cur : cur.slice(0, view));
	const shown = $derived(view === null ? position : positionAt(tree, shownPath));
	const shownMove = $derived(
		shownPath.length > 0 ? (nodeAt(tree, shownPath) as MoveNode) : undefined
	);
	const hasNotes = (node?: MoveNode) => Boolean(node?.comment || node?.shapes?.length);
	const side = (white: boolean) => (white ? 'White' : 'Black');
	const opponent = side(color === 'black');

	// The opponent replies on their own after a short pause.
	$effect(() => {
		if (!current || atEnd || mine || !live) return;
		const next = [...cur, end[cur.length]];
		const timer = setTimeout(() => (cur = next), OPPONENT_DELAY_MS);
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
			cur = [...cur, end[cur.length]];
			return;
		}
		if (!played) {
			review(key, Rating.Again);
			if (!current.retry) misses.push({ line: current.line, path: cur, played: san });
		}
		played = san;
		redraw++;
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
		if (leg < legs.length) cur = legs[leg].start;
		played = undefined;
		revealed = false;
		view = null;
	}

	function back() {
		view = Math.max(0, (view ?? cur.length) - 1);
	}

	function forward() {
		if (view === null) return;
		view = view + 1 >= cur.length ? null : view + 1;
	}

	function onkeydown(e: KeyboardEvent) {
		if (!current || e.metaKey || e.ctrlKey || e.altKey) return;
		if (e.key === 'ArrowLeft') back();
		else if (e.key === 'ArrowRight') forward();
		else if (e.key === 'Enter' && atEnd && live) nextLine();
		else return;
		e.preventDefault();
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
		<div class="diagram">
			<figure>
				<Board
					pos={shown.pos}
					orientation={color}
					lastMove={shown.lastMove}
					hint={live ? hint : undefined}
					shapes={showNotes ? shownMove?.shapes : []}
					onmove={live && mine && !atEnd ? onmove : undefined}
				/>
				<figcaption>
					{side(shownPath.length % 2 === 0)} to play.
				</figcaption>
			</figure>
			<div class="steps">
				<button onclick={back} disabled={shownPath.length === 0}> ← Back </button>
				<button onclick={forward} disabled={live}>Forward →</button>
				{#if !live}<button class="link" onclick={() => (view = null)}>Resume</button>{/if}
			</div>
		</div>

		<div class="text" aria-live="polite">
			{#if atBranch && !atEnd}
				<p class="note">Back to where the lines branch.</p>
			{/if}

			{#if !live}
				<p class="prompt muted">
					{#if shownMove}Looking back at <San san={shownMove.san} />.
					{:else}Looking back at the starting position.{/if}
					Press → or Resume to carry on.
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

			{#if cur.length > 0}
				<Line
					sans={sansAt(tree, cur)}
					muted={current.start.length}
					strong={live ? undefined : shownPath.length - 1}
				/>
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
	.page {
		display: grid;
		grid-template-columns: auto minmax(0, 1fr);
		gap: var(--space-12);
		align-items: start;
	}
	figure {
		margin: 0;
	}
	.diagram {
		width: clamp(18rem, 100svh - 18rem, 32rem);
	}
	figcaption {
		margin-top: var(--space-3);
		font-style: italic;
		color: var(--pencil);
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
	.steps {
		display: flex;
		gap: var(--space-2);
		align-items: baseline;
		margin-top: var(--space-3);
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
	@media (max-width: 860px) {
		.page {
			grid-template-columns: minmax(0, 1fr);
			gap: var(--space-6);
		}
		.diagram {
			width: min(100%, 32rem);
		}
	}
</style>
