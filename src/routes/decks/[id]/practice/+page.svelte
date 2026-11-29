<script lang="ts">
	import { resolve } from '$app/paths';
	import Board from '#lib/components/Board.svelte';
	import Line from '#lib/components/Line.svelte';
	import San from '#lib/components/San.svelte';
	import { formatInterval, grades, previewIntervals, Rating, type Grade } from '#lib/srs.js';
	import { nodeAt, positionAt, sansAt } from '#lib/tree.js';
	import { makeSan } from 'chessops/san';
	import type { Move } from 'chessops/types';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	// Cards graded "Again" or still in learning come back later in the same session.
	const LEARN_AHEAD_MS = 20 * 60_000;

	// svelte-ignore state_referenced_locally
	let queue = $state(data.queue);
	let index = $state(0);
	// ask → right (grade it) or missed (try again) → answered (shown after a miss).
	let phase = $state<'ask' | 'missed' | 'right' | 'answered'>('ask');
	/** Your latest wrong move on this card. */
	let played = $state<string>();
	/** Whether you found the book move yourself after a miss. */
	let recovered = $state(false);
	let showNotes = $state(false);
	let redraw = $state(0);
	let saving = $state(false);
	let saveError = $state(false);
	let correct = $state(0);
	let answered = $state(0);

	const item = $derived(queue[index]);
	const tree = $derived(data.deck.tree);
	const asking = $derived(phase === 'ask' || phase === 'missed');
	const asked = $derived.by(() => {
		void redraw; // a fresh position puts back a wrong move the board already shows
		return item && positionAt(tree, item.path);
	});
	const answer = $derived(item && nodeAt(tree, item.path).children[0]);
	const after = $derived(item && positionAt(tree, [...item.path, 0]));
	const line = $derived(item ? sansAt(tree, item.path) : []);
	const intervals = $derived(item && phase === 'right' ? previewIntervals(item.card) : undefined);
	const nextDue = $derived(data.stats.nextDue);

	async function submit(rating: Grade): Promise<boolean> {
		saving = true;
		saveError = false;
		try {
			const res = await fetch(`/decks/${data.deck.id}/review`, {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ key: item.key, rating })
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

	async function onmove(move: Move) {
		const san = makeSan(asked.pos, move);
		if (phase === 'ask') answered++;
		if (san === answer.san) {
			if (phase === 'ask') correct++;
			recovered = phase === 'missed';
			phase = recovered ? 'answered' : 'right';
			return;
		}
		played = san;
		redraw++;
		if (phase === 'ask') {
			phase = 'missed';
			await submit(Rating.Again);
		}
	}

	function next() {
		index++;
		phase = 'ask';
		played = undefined;
		recovered = false;
		saveError = false;
	}

	async function grade(rating: Grade) {
		if (await submit(rating)) next();
	}

	function onkeydown(e: KeyboardEvent) {
		if (saving || asking || e.metaKey || e.ctrlKey || e.altKey) return;
		if (phase === 'right' && ['1', '2', '3', '4'].includes(e.key)) {
			void grade(Number(e.key) as Grade);
		} else if ((e.key === 'Enter' || e.key === ' ') && phase === 'answered') {
			if (saveError) void submit(Rating.Again).then((ok) => ok && next());
			else next();
		} else return;
		e.preventDefault();
	}

	const toPlay = (ply: number) => (ply % 2 === 0 ? 'White' : 'Black');
</script>

<svelte:window {onkeydown} />

<div class="head">
	<h1>{data.deck.name}</h1>
	<p class="meta">
		Practice
		{#if item}<span class="count">{queue.length - index} left</span>{/if}
	</p>
</div>

{#if item}
	<div class="page">
		<figure class="diagram">
			<Board
				pos={asking ? asked.pos : after.pos}
				orientation={data.deck.color}
				lastMove={asking ? asked.lastMove : after.lastMove}
				shapes={showNotes && !asking ? answer.shapes : []}
				onmove={asking && !saving ? onmove : undefined}
			/>
			<figcaption>
				{#if asking}{toPlay(item.path.length)} to play. What’s your move?
				{:else}{toPlay(item.path.length)} played <San san={answer.san} />.{/if}
			</figcaption>
		</figure>

		<div class="text" aria-live="polite">
			{#if phase === 'ask'}
				<p class="prompt">Play the book move on the board.</p>
				{#if line.length}<Line sans={line} muted={line.length} />{/if}
			{:else if phase === 'missed'}
				<p class="verdict wrong" role="status">
					<San san={played!} /> isn’t the book move. Try again.
				</p>
				{#if line.length}<Line sans={line} muted={line.length} />{/if}
				<div>
					<button disabled={saving} onclick={() => (phase = 'answered')}>Show the book move</button>
				</div>
				{#if saveError}
					<p class="error" role="alert">The review wasn’t saved. Check the connection.</p>
				{/if}
			{:else}
				<p class="verdict" role="status">
					{#if phase === 'right'}Correct: <San san={answer.san} />.
					{:else if recovered}Correct on a second try: <San san={answer.san} />.
					{:else}The book move is <San san={answer.san} />.{/if}
				</p>
				<Line sans={[...line, answer.san]} muted={line.length} strong={line.length} />

				<div class="notes">
					<button class="link" onclick={() => (showNotes = !showNotes)} aria-pressed={showNotes}>
						{showNotes ? 'Hide notes' : 'Show notes'}
					</button>
					{#if showNotes}
						{#if answer.comment}<p class="comment">{answer.comment}</p>
						{:else if !answer.shapes?.length}<p class="muted">No note on this move.</p>{/if}
					{/if}
				</div>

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
							{saveError ? 'Try again' : 'Next card'}
						</button>
						<span class="muted hint">or press Enter</span>
					</div>
				{/if}
			{/if}
		</div>
	</div>
{:else}
	<div class="done">
		{#if queue.length === 0 && data.stats.due + data.stats.unseen + data.stats.learned === 0}
			<p>This deck has no positions to practice yet. Add your moves to it first.</p>
		{:else if queue.length === 0}
			<p>
				Nothing is due right now.
				{#if nextDue}The next card is due in {formatInterval(nextDue.getTime() - Date.now())}.{/if}
				{#if data.stats.unseen > 0}You’ve reached today’s limit for new cards.{/if}
			</p>
		{:else}
			<p>
				Practice finished: {correct} of {answered} answered correctly.
			</p>
		{/if}
		<p class="links">
			<a href={resolve('/decks/[id]', { id: data.deck.id })}>Back to the deck</a>
			<a href={resolve('/decks/[id]/lines', { id: data.deck.id })}>Play through lines</a>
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
		gap: var(--space-4);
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
	.diagram {
		margin: 0;
		width: clamp(18rem, 100svh - 18rem, 32rem);
	}
	figcaption {
		margin-top: var(--space-3);
		font-style: italic;
		color: var(--pencil);
	}
	figcaption :global(.san) {
		font-style: normal;
		font-weight: 650;
		color: var(--ink);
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
	.prompt {
		font-size: var(--text-l);
	}
	.verdict {
		font-size: var(--text-l);
		font-weight: 600;
	}
	.verdict.wrong {
		color: var(--red-pencil);
	}
	.comment {
		font-style: italic;
	}
	.notes {
		display: grid;
		gap: var(--space-2);
		justify-items: start;
	}
	.grades {
		display: grid;
		grid-template-columns: repeat(4, minmax(0, 1fr));
		gap: var(--space-2);
		margin-top: var(--space-2);
	}
	.grades button {
		display: grid;
		justify-items: center;
		padding: var(--space-2);
	}
	.key {
		font-size: var(--text-s);
		opacity: 0.7;
	}
	.interval {
		font-size: var(--text-s);
		font-variant-numeric: tabular-nums;
	}
	.hint {
		font-size: var(--text-s);
		margin-left: var(--space-2);
	}
	.done {
		max-width: var(--measure);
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
