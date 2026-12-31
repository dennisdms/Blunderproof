<script lang="ts">
	import { resolve } from '$app/paths';
	import Line from '#lib/components/Line.svelte';
	import San from '#lib/components/San.svelte';
	import Back from '#lib/components/Back.svelte';
	import { returnOnClick } from '#lib/trail.svelte.js';
	import Study from '#lib/components/Study.svelte';
	import type { StudyTab, Tab } from '#lib/study.js';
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
	let tab = $state<Tab>('moves');
	const tabs: StudyTab[] = [
		{ id: 'notes', label: 'Notes', content: notes },
		{ id: 'moves', label: 'Moves' }
	];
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

{#snippet head()}
	<div class="head">
		<Back href={resolve('/decks/(library)/[[id]]', { id: data.deck.id })} label="Deck" />
		<h1>{data.deck.name}</h1>
		<p class="meta">
			<span class="doing">
				Play through lines{#if from.length > 0}
					from <San san={sansAt(tree, from).at(-1)!} />{/if}
			</span>
			{#if current}
				<span class="count">
					{current.retry
						? 'Going over a miss again'
						: `Line ${current.line + 1} of ${lines.length}`}
				</span>
			{/if}
			{#if !due && lines.length > 0}<span>Nothing is due, so every line is played.</span>{/if}
		</p>
	</div>
{/snippet}

{#snippet actions()}
	<div class="text" aria-live="polite">
		{#if atBranch && !atEnd}
			<p class="note">Back to where the lines branch.</p>
		{/if}

		{#if live && played && expected}
			<p class="verdict wrong" role="status">
				<San san={played} /> isn’t the book move. Try again.
			</p>
			{#if revealed}
				<p>The book move is <strong><San san={expected.san} /></strong>.</p>
			{:else}
				<div><button onclick={() => (revealed = true)}>Show the book move</button></div>
			{/if}
		{:else if live && atEnd}
			<p class="verdict" role="status">End of the line.</p>
		{/if}

		{#if saveError}
			<p class="error" role="alert">Some reviews weren’t saved. Check the connection.</p>
		{/if}

		{#if atEnd}
			<div>
				<button class="primary" onclick={nextLine}>
					{leg + 1 < legs.length || (misses.length > 0 && !retriesQueued) ? 'Next line' : 'Finish'}
				</button>
				<span class="muted hint">or press Enter</span>
			</div>
		{/if}
	</div>
{/snippet}

{#snippet notes()}
	{#if shownMove?.comment}
		<p class="comment"><San san={shownMove.san} />: {shownMove.comment}</p>
	{:else if !hasNotes(shownMove)}
		<p class="muted">No note on this move.</p>
	{/if}
	{#if live && revealed && expected?.comment}
		<p class="comment"><San san={expected.san} />: {expected.comment}</p>
	{/if}
{/snippet}

{#if current}
	<Study
		top={head}
		{tree}
		path={shownPath}
		onselect={select}
		{color}
		{tabs}
		bind:tab
		actions={(atBranch && !atEnd) || (live && ((played && expected) || atEnd)) || saveError
			? actions
			: undefined}
		{visible}
		follow={cur}
		empty=""
		hint={live ? hint : undefined}
		shapes={tab === 'notes' ? shownMove?.shapes : []}
		onmove={live && mine && !atEnd ? onmove : undefined}
	/>
{:else}
	<div class="bare">{@render head()}</div>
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
			<a
				href={resolve('/decks/(library)/[[id]]', { id: data.deck.id })}
				onclickcapture={returnOnClick}
			>
				Back to the deck
			</a>
		</p>
	</div>
{/if}

<style>
	/* The title and what's being practiced on one line, to leave the height to the board. */
	.head {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0 var(--space-3);
	}
	h1 {
		margin: 0;
		font-size: var(--text-l);
	}
	.meta {
		margin: 0;
		font-size: var(--text-s);
		color: var(--fg-muted);
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		gap: var(--space-1) var(--space-4);
	}
	.count {
		font-size: var(--text-xs);
		align-self: center;
		padding: 0 var(--space-2);
		border: 1px solid var(--border-strong);
		border-radius: var(--radius);
	}
	.text {
		display: grid;
		gap: var(--space-3);
	}
	.text p {
		margin: 0;
	}
	.note {
		color: var(--fg-muted);
		font-style: italic;
	}
	.verdict {
		font-size: var(--text-m);
	}
	.verdict {
		font-weight: 600;
	}
	.verdict.wrong {
		color: var(--danger);
	}
	.comment {
		font-style: italic;
	}
	.comment :global(.san) {
		font-style: normal;
		font-weight: 700;
	}
	.hint {
		font-size: var(--text-xs);
		margin-left: var(--space-2);
	}
	.done {
		margin-top: var(--space-6);
		padding: var(--space-4) var(--space-6);
		border: 1px solid var(--border);
		border-radius: var(--radius-l);
		background: var(--bg-panel);
	}
	.misses {
		padding-left: var(--space-6);
		display: grid;
		gap: var(--space-2);
	}
	.misses :global(.muted) {
		font-size: var(--text-s);
	}
	.links {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-6);
		margin-bottom: 0;
	}
	@media (max-width: 760px) {
		h1 {
			font-size: var(--text-m);
			overflow: hidden;
			text-overflow: ellipsis;
			white-space: nowrap;
			min-width: 0;
		}
		/* One row: the title gives way to what's being practiced. */
		.head {
			flex-wrap: nowrap;
			align-items: center;
			gap: var(--space-3);
			min-width: 0;
		}
		.meta {
			flex-wrap: nowrap;
			align-items: center;
			gap: var(--space-3);
			white-space: nowrap;
		}
		.doing {
			display: none;
		}
		.bare {
			padding: var(--space-3) var(--space-3) 0;
		}
		.done {
			margin: var(--space-4) var(--space-3) 0;
			padding: var(--space-3) var(--space-4);
		}
	}
</style>
