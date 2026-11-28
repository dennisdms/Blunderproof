<script lang="ts">
	import { resolve } from '$app/paths';
	import Board from '#lib/components/Board.svelte';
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
	let phase = $state<'ask' | 'right' | 'wrong'>('ask');
	let played = $state<string>();
	let saving = $state(false);
	let saveError = $state(false);
	let correct = $state(0);
	let answered = $state(0);

	const item = $derived(queue[index]);
	const tree = $derived(data.deck.tree);
	const asked = $derived(item && positionAt(tree, item.path));
	const answer = $derived(item && nodeAt(tree, item.path).children[0]);
	const after = $derived(item && positionAt(tree, [...item.path, 0]));
	const line = $derived(item ? sansAt(tree, item.path) : []);
	const intervals = $derived(item && phase === 'right' ? previewIntervals(item.card) : undefined);
	const grading = $derived(data.mode === 'due');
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
		answered++;
		if (san === answer.san) {
			correct++;
			phase = 'right';
			return;
		}
		played = san;
		phase = 'wrong';
		if (grading) await submit(Rating.Again);
	}

	function next() {
		index++;
		phase = 'ask';
		played = undefined;
		saveError = false;
	}

	async function grade(rating: Grade) {
		if (await submit(rating)) next();
	}

	function onkeydown(e: KeyboardEvent) {
		if (saving || phase === 'ask' || e.metaKey || e.ctrlKey || e.altKey) return;
		if (phase === 'right' && grading && ['1', '2', '3', '4'].includes(e.key)) {
			void grade(Number(e.key) as Grade);
		} else if ((e.key === 'Enter' || e.key === ' ') && (phase === 'wrong' || !grading)) {
			if (saveError) void submit(Rating.Again).then((ok) => ok && next());
			else next();
		} else return;
		e.preventDefault();
	}

	const toPlay = (ply: number) => (ply % 2 === 0 ? 'White' : 'Black');
</script>

<svelte:window {onkeydown} />

{#snippet moves(sans: string[], last?: string)}
	{#each last ? [...sans, last] : sans as san, ply (ply)}
		<span class="ply" class:last={last && ply === sans.length}>
			{#if ply % 2 === 0}<span class="num">{ply / 2 + 1}.</span>{/if}<San {san} />
		</span>
	{/each}
{/snippet}

<div class="head">
	<h1>{data.deck.name}</h1>
	<p class="meta">
		{data.mode === 'all' ? 'Run-through: every position once' : 'Practice'}
		{#if item}<span class="count">{queue.length - index} left</span>{/if}
	</p>
</div>

{#if item}
	<div class="page">
		<figure class="diagram">
			<Board
				pos={phase === 'ask' ? asked.pos : after.pos}
				orientation={data.deck.color}
				lastMove={phase === 'ask' ? asked.lastMove : after.lastMove}
				onmove={phase === 'ask' ? onmove : undefined}
			/>
			<figcaption>
				{#if phase === 'ask'}{toPlay(item.path.length)} to play. What’s your move?
				{:else}{toPlay(item.path.length)} played <San san={answer.san} />.{/if}
			</figcaption>
		</figure>

		<div class="text" aria-live="polite">
			{#if phase === 'ask'}
				<p class="prompt">Play the book move on the board.</p>
				{#if line.length}<p class="line">{@render moves(line)}</p>{/if}
			{:else}
				<p class="verdict" class:wrong={phase === 'wrong'} role="status">
					{#if phase === 'right'}Correct: <San san={answer.san} />.
					{:else}You played <San san={played!} />. The book move is <San san={answer.san} />.{/if}
				</p>
				{#if answer.comment}<p class="comment">{answer.comment}</p>{/if}
				<p class="line">{@render moves(line, answer.san)}</p>

				{#if saveError}
					<p class="error" role="alert">
						The review wasn’t saved. Check the connection and try again.
					</p>
				{/if}

				{#if phase === 'right' && grading && intervals}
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
				{data.mode === 'all' ? 'Run-through finished' : 'Practice finished'}:
				{correct} of {answered} answered correctly.
			</p>
		{/if}
		<p class="links">
			<a href={resolve('/decks/[id]', { id: data.deck.id })}>Back to the deck</a>
			{#if data.mode === 'due'}
				<a href="{resolve('/decks/[id]/practice', { id: data.deck.id })}?mode=all">
					Run through every position
				</a>
			{/if}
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
	.line {
		color: var(--pencil);
		line-height: 1.9;
	}
	.ply {
		white-space: nowrap;
		margin-right: 0.35em;
	}
	.ply.last {
		color: var(--ink);
		font-weight: 650;
	}
	.num {
		font-variant-numeric: tabular-nums;
		margin-right: 0.15em;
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
