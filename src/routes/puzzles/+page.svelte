<script lang="ts">
	import { resolve } from '$app/paths';
	import { makeSan } from 'chessops/san';
	import type { Move } from 'chessops/types';
	import { makeUci, parseUci } from 'chessops/util';
	import San from '#lib/components/San.svelte';
	import Study from '#lib/components/Study.svelte';
	import { evaluate } from '#lib/evaluate.js';
	import { gameTree } from '#lib/games.js';
	import { whiteWin } from '#lib/review.js';
	import { formatInterval, grades, previewIntervals, Rating, type Grade } from '#lib/srs.js';
	import type { Tab } from '#lib/study.js';
	import { acceptable, CAUSES } from '#lib/targets.js';
	import { addMove, positionAt, type Path } from '#lib/tree.js';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	// Puzzles graded "Again" or still in learning come back later in the same session.
	const LEARN_AHEAD_MS = 20 * 60_000;

	// svelte-ignore state_referenced_locally
	let queue = $state(data.queue);
	let index = $state(0);
	// ask → right (grade it) or missed (try again) → found (played it after a miss) or answered.
	let phase = $state<'ask' | 'missed' | 'right' | 'found' | 'answered'>('ask');
	let played = $state<string>();
	let checking = $state(false);
	let checkError = $state<string>();
	let tab = $state<Tab>('moves');
	let view = $state<Path | null>(null);
	let saving = $state(false);
	let saveError = $state(false);
	let correct = $state(0);
	let answered = $state(0);

	const item = $derived(queue[index]);
	const asking = $derived(phase === 'ask' || phase === 'missed');
	const asked = $derived(item && item.moves.map(() => 0));
	const base = $derived(item && gameTree(item.moves));
	const pos = $derived(item && positionAt(base, asked).pos);
	const solution = $derived(item && parseUci(item.solution));
	const solutionSan = $derived(item && solution && makeSan(pos, solution));
	// Once answered, the engine's move is on the board.
	const shown = $derived(
		item && !asking && solution && pos.isLegal(solution)
			? addMove(base, asked, solution)
			: undefined
	);
	const tree = $derived(shown?.tree ?? base);
	const live = $derived(shown?.path ?? asked);
	const shownPath = $derived(view ?? live);
	const select = (path: Path) => (view = path.join(',') === live.join(',') ? null : path);
	const intervals = $derived(item && phase === 'right' ? previewIntervals(item.card) : undefined);
	const cause = $derived(item && CAUSES.find((c) => c.id === item.cause));

	async function submit(rating: Grade): Promise<boolean> {
		saving = true;
		saveError = false;
		try {
			const res = await fetch('/puzzles/review', {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ id: item.id, rating })
			});
			if (!res.ok) throw new Error(String(res.status));
			const { card } = (await res.json()) as { card: typeof item.card };
			const due = new Date(card.due);
			if (due.getTime() - Date.now() < LEARN_AHEAD_MS) {
				queue.push({ ...item, card: { ...card, due, last_review: new Date(card.last_review!) } });
			}
			return true;
		} catch {
			saveError = true;
			return false;
		} finally {
			saving = false;
		}
	}

	/** The engine's move, or one that gives away less than the tolerance. */
	async function good(move: Move): Promise<boolean> {
		if (makeUci(move) === item.solution) return true;
		const next = pos.clone();
		next.play(move);
		const after = whiteWin(await evaluate(item.engineId, next));
		return after !== undefined && acceptable(item.bestWin, after, pos.turn);
	}

	async function onmove(move: Move) {
		if (checking) return;
		const san = makeSan(pos, move);
		checking = true;
		checkError = undefined;
		let ok: boolean;
		try {
			ok = await good(move);
		} catch (e) {
			checkError = `${(e as Error).message} Only the engine’s move counts until it’s back.`;
			ok = false;
		} finally {
			checking = false;
		}
		if (phase === 'ask') answered++;
		if (ok) {
			if (phase === 'ask') correct++;
			played = san;
			phase = phase === 'missed' ? 'found' : 'right';
			return;
		}
		played = san;
		if (phase === 'ask') {
			phase = 'missed';
			await submit(Rating.Again);
		}
	}

	function next() {
		index++;
		phase = 'ask';
		played = undefined;
		saveError = false;
		checkError = undefined;
		view = null;
	}

	async function grade(rating: Grade) {
		if (await submit(rating)) next();
	}

	function onkeydown(e: KeyboardEvent) {
		const el = e.target as HTMLElement | null;
		if (el?.closest('input, textarea, select, [contenteditable]')) return;
		if (saving || asking || e.metaKey || e.ctrlKey || e.altKey) return;
		if (phase === 'right' && ['1', '2', '3', '4'].includes(e.key)) {
			void grade(Number(e.key) as Grade);
		} else if (
			(e.key === 'Enter' || e.key === ' ') &&
			(phase === 'found' || phase === 'answered')
		) {
			if (saveError) void submit(Rating.Again).then((ok) => ok && next());
			else next();
		} else return;
		e.preventDefault();
	}
</script>

<svelte:window {onkeydown} />
<svelte:head><title>Puzzles · Blunderproof</title></svelte:head>

{#snippet head()}
	<div class="head">
		<span class="crumb">
			<a href={resolve('/review')}>Review</a> <span aria-hidden="true">/</span>
		</span>
		<h1>Puzzles</h1>
		{#if item}<span class="count">{queue.length - index} left</span>{/if}
	</div>
{/snippet}

{#snippet caption()}
	{#if item}
		{`${pos.turn === 'white' ? 'White' : 'Black'} to move: ${item.kind === 'better' ? 'find the best move' : 'punish the mistake'}.`}
	{/if}
{/snippet}

{#snippet actions()}
	<div class="text" aria-live="polite">
		{#if phase === 'ask'}
			<p>
				{item.kind === 'better'
					? 'You went wrong here in a game. Find the move.'
					: 'You made a mistake here. Show why it loses.'}
			</p>
			{#if checking}<p class="muted" role="status">Checking…</p>{/if}
			{#if checkError}<p class="error" role="alert">{checkError}</p>{/if}
		{:else if phase === 'missed'}
			<p class="verdict wrong" role="status"><San san={played!} /> isn’t it. Try again.</p>
			{#if checking}<p class="muted" role="status">Checking…</p>{/if}
			{#if checkError}<p class="error" role="alert">{checkError}</p>{/if}
			<div>
				<button disabled={saving || checking} onclick={() => (phase = 'answered')}>
					Show the move
				</button>
			</div>
		{:else}
			<p class="verdict" role="status">
				{#if phase === 'right'}Correct: <San san={played!} />{played !== solutionSan
						? `; the engine’s move was ${solutionSan}.`
						: '.'}
				{:else if phase === 'found'}<San san={played!} /> works. Counted as a miss.
				{:else}The move is <San san={solutionSan!} />.{/if}
			</p>
			<p class="source">
				From
				{#if item.databaseId}
					<a
						href="{resolve('/databases/[id]/games/[game]', {
							id: item.databaseId,
							game: item.gameId
						})}?ply={item.ply}"
					>
						{item.white} – {item.black}
					</a>{:else}{item.white} – {item.black}{/if}, move {Math.ceil(item.ply / 2)}{#if cause}
					· {cause.label}{/if}
			</p>
			{#if item.lesson}<p class="lesson">“{item.lesson}”</p>{/if}

			{#if saveError}
				<p class="error" role="alert">
					The review wasn’t saved. Check the connection and try again.
				</p>
			{/if}

			{#if phase === 'right' && intervals}
				<div class="grades" role="group" aria-label="How well did you know it?">
					{#each grades as g (g.rating)}
						<button
							class:primary={g.rating === Rating.Good}
							disabled={saving}
							onclick={() => grade(g.rating)}
						>
							<span class="key">{g.rating}</span>
							{g.label}
							<span class="interval">{intervals[g.rating]}</span>
						</button>
					{/each}
				</div>
			{:else}
				<div>
					<button
						class="primary"
						disabled={saving}
						onclick={() =>
							saveError ? void submit(Rating.Again).then((ok) => ok && next()) : next()}
					>
						{saveError ? 'Try again' : 'Next puzzle'}
					</button>
					<span class="muted hint">or press Enter</span>
				</div>
			{/if}
		{/if}
	</div>
{/snippet}

{#if item}
	<Study
		top={head}
		{tree}
		path={shownPath}
		onselect={select}
		color={pos.turn}
		bind:tab
		{caption}
		{actions}
		follow={live}
		onmove={asking && !view && !saving && !checking ? onmove : undefined}
	/>
{:else}
	<div class="bare">
		{@render head()}
		<div class="done">
			{#if data.stats.due + data.stats.unseen === 0 && answered === 0}
				<p>No puzzles yet.</p>
				<p class="muted">
					They come from <a href={resolve('/review')}>reviewing your games</a>: each moment you
					needed help with becomes one.
				</p>
			{:else if answered === 0}
				<p>
					Nothing is due right now.
					{#if data.stats.nextDue}The next puzzle is due in {formatInterval(
							data.stats.nextDue.getTime() - Date.now()
						)}.{/if}
					{#if data.stats.unseen > 0}You’ve reached today’s limit for new puzzles (<a
							href={resolve('/settings')}
						>
							{data.stats.perDay} a day
						</a>).{/if}
				</p>
			{:else}
				<p>Puzzles finished: {correct} of {answered} solved.</p>
			{/if}
		</div>
	</div>
{/if}

<style>
	.head {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		gap: 0 var(--space-4);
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
	}
	.count {
		font-family: var(--mono);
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
	.verdict {
		font-size: var(--text-m);
		font-weight: 600;
	}
	.verdict.wrong {
		color: var(--danger);
	}
	.source {
		font-size: var(--text-s);
		color: var(--fg-muted);
	}
	.lesson {
		font-style: italic;
	}
	.grades {
		display: grid;
		grid-template-columns: repeat(4, minmax(0, 1fr));
		gap: var(--space-2);
	}
	.grades button {
		display: grid;
		justify-items: center;
		gap: 1px;
		padding: var(--space-2) var(--space-1);
	}
	.key {
		font-family: var(--mono);
		font-size: var(--text-xs);
		opacity: 0.65;
	}
	.interval {
		font-family: var(--mono);
		font-size: var(--text-xs);
		font-weight: 400;
		opacity: 0.8;
	}
	.hint {
		font-size: var(--text-xs);
		margin-left: var(--space-2);
	}
	.done {
		max-width: var(--measure);
		margin-top: var(--space-6);
		padding: var(--space-4) var(--space-6);
		border: 1px solid var(--border);
		border-radius: var(--radius);
		background: var(--bg-panel);
	}
	.done p {
		margin: 0;
	}
	.done p + p {
		margin-top: var(--space-2);
		font-size: var(--text-s);
	}
</style>
