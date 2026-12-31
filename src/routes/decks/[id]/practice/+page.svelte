<script lang="ts">
	import { resolve } from '$app/paths';
	import San from '#lib/components/San.svelte';
	import Back from '#lib/components/Back.svelte';
	import { returnOnClick } from '#lib/trail.svelte.js';
	import Study from '#lib/components/Study.svelte';
	import type { StudyTab, Tab } from '#lib/study.js';
	import { formatInterval, grades, previewIntervals, Rating, type Grade } from '#lib/srs.js';
	import { nodeAt, positionAt, type Path } from '#lib/tree.js';
	import { makeSan } from 'chessops/san';
	import type { Move } from 'chessops/types';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	// Cards graded "Again" or still in learning come back later in the same session.
	const LEARN_AHEAD_MS = 20 * 60_000;

	// svelte-ignore state_referenced_locally
	let queue = $state(data.queue);
	let index = $state(0);
	// ask (nothing shown but the board) → right (grade it) or missed (try again) → found (played it after a miss) or answered
	// (shown). Either way a miss stays a miss.
	let phase = $state<'ask' | 'missed' | 'right' | 'found' | 'answered'>('ask');
	/** Your latest wrong move on this card. */
	let played = $state<string>();
	let tab = $state<Tab>('moves');
	const tabs: StudyTab[] = [
		{ id: 'notes', label: 'Notes', content: notes },
		{ id: 'moves', label: 'Moves' }
	];
	/** The position on the board while looking back; null follows the card. */
	let view = $state<Path | null>(null);
	let saving = $state(false);
	let saveError = $state(false);
	let correct = $state(0);
	let answered = $state(0);

	const item = $derived(queue[index]);
	const tree = $derived(data.deck.tree);
	const asking = $derived(phase === 'ask' || phase === 'missed');
	const asked = $derived(item && positionAt(tree, item.path));
	const answer = $derived(item && nodeAt(tree, item.path).children[0]);
	/** The card's position while asking, the answer's after. */
	const live = $derived(item && (asking ? item.path : [...item.path, 0]));
	const shownPath = $derived(view ?? live);
	// Only the moves leading to the card, plus the answer once it's out.
	const visible = (path: Path) => path.every((v, i) => v === live[i]) && path.length <= live.length;
	const select = (path: Path) => (view = path.join(',') === live.join(',') ? null : path);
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
		view = null;
	}

	async function grade(rating: Grade) {
		if (await submit(rating)) next();
	}

	function onkeydown(e: KeyboardEvent) {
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

{#snippet head()}
	<div class="head">
		<Back href={resolve('/decks/(library)/[[id]]', { id: data.deck.id })} label="Deck" />
		<h1>{data.deck.name}</h1>
		<p class="meta">
			Practice
			{#if item}<span class="count">{queue.length - index} left</span>{/if}
		</p>
	</div>
{/snippet}

{#snippet actions()}
	<div class="text" aria-live="polite">
		{#if phase === 'missed'}
			<p class="verdict wrong" role="status">
				<San san={played!} /> isn’t the book move. Try again.
			</p>
			<div>
				<button disabled={saving} onclick={() => (phase = 'answered')}> Show the book move </button>
			</div>
			{#if saveError}
				<p class="error" role="alert">The review wasn’t saved. Check the connection.</p>
			{/if}
		{:else}
			<p class="verdict" role="status">
				{#if phase === 'right'}Correct: <San san={answer.san} />.
				{:else if phase === 'found'}<San san={answer.san} /> is the book move. Counted as a miss.
				{:else}The book move is <San san={answer.san} />.{/if}
			</p>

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
{/snippet}

{#snippet notes()}
	{#if asking}<p class="muted">The note on the book move shows once you’ve answered.</p>
	{:else if answer.comment}<p class="comment"><San san={answer.san} />: {answer.comment}</p>
	{:else if !answer.shapes?.length}<p class="muted">No note on this move.</p>{/if}
{/snippet}

{#if item}
	<Study
		top={head}
		{tree}
		path={shownPath}
		onselect={select}
		color={data.deck.color}
		{tabs}
		bind:tab
		actions={phase === 'ask' ? undefined : actions}
		{visible}
		follow={live}
		empty=""
		shapes={tab === 'notes' && !asking && !view ? answer.shapes : []}
		onmove={asking && !view && !saving ? onmove : undefined}
	/>
{:else}
	<div class="bare">{@render head()}</div>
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
			<a
				href={resolve('/decks/(library)/[[id]]', { id: data.deck.id })}
				onclickcapture={returnOnClick}
			>
				Back to the deck
			</a>
			<a href={resolve('/decks/[id]/lines', { id: data.deck.id })}>Play through lines</a>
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
		gap: var(--space-4);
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
	.verdict {
		font-size: var(--text-m);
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
		font-size: var(--text-xs);
		opacity: 0.65;
	}
	.interval {
		font-size: var(--text-xs);
		font-weight: 400;
		opacity: 0.8;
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
		.bare {
			padding: var(--space-3) var(--space-3) 0;
		}
		.done {
			margin: var(--space-4) var(--space-3) 0;
			padding: var(--space-3) var(--space-4);
		}
	}
</style>
