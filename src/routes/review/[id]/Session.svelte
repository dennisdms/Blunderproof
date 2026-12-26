<script lang="ts">
	import { onDestroy } from 'svelte';
	import { enhance } from '$app/forms';
	import { invalidateAll } from '$app/navigation';
	import { resolve } from '$app/paths';
	import Player from '#lib/components/Player.svelte';
	import San from '#lib/components/San.svelte';
	import Study from '#lib/components/Study.svelte';
	import { clocksAt, formatTimeControl, gameTree, moveTimes } from '#lib/games.js';
	import type { Tab } from '#lib/study.js';
	import { resultFor } from '#lib/targets.js';
	import type { MoveNode, Path } from '#lib/tree.js';
	import type { PageData } from './$types';

	/** One game's review, notes on its moves; the page starts a new one for each game. */
	let { data }: { data: PageData } = $props();

	// svelte-ignore state_referenced_locally
	const { game: g, review, nothing } = data;
	const side = review.side;
	const opponent = side === 'white' ? 'black' : 'white';
	const mainLine = g.moves.map(() => 0);
	/** Whose move a ply is. */
	const mine = (ply: number) => (ply % 2 === 1) === (side === 'white');
	/** A ply's move with its number; ply 0 stands for the whole game. */
	const moveName = (ply: number) =>
		ply === 0
			? 'The game'
			: `${Math.ceil(ply / 2)}${ply % 2 === 1 ? '.' : '…'} ${g.moves[ply - 1]}`;

	let path = $state<Path>([]);
	let tab = $state<Tab>('moves');
	const ply = $derived(path.length);
	const status = $derived(data.review.status);

	let saving = $state(false);
	let saveError = $state<string>();

	async function send(url: string, method: string, body?: unknown) {
		saveError = undefined;
		try {
			const res = await fetch(url, {
				method,
				headers: { 'content-type': 'application/json' },
				body: body === undefined ? undefined : JSON.stringify(body),
				// Sent even while the page is closing.
				keepalive: true
			});
			if (!res.ok) throw new Error(String(res.status));
			return true;
		} catch {
			saveError = 'That wasn’t saved. Check the connection and try again.';
			return false;
		}
	}

	// Notes by ply, saved a moment after you stop typing, or at once when you leave or finish.
	let notes = $state<Record<string, string>>({ ...review.notes });
	let noteTimer: ReturnType<typeof setTimeout> | undefined;
	let unsaved = false;
	function setNote(at: number, text: string) {
		notes[at] = text;
		unsaved = true;
		clearTimeout(noteTimer);
		noteTimer = setTimeout(() => void saveNotes(), 500);
	}
	async function saveNotes() {
		clearTimeout(noteTimer);
		if (!unsaved) return true;
		unsaved = false;
		const saved = await send(`/review/${review.id}/notes`, 'PUT', notes);
		if (!saved) unsaved = true;
		return saved;
	}
	onDestroy(() => void saveNotes());

	const noted = $derived(
		Object.keys(notes)
			.filter((p) => notes[p]?.trim())
			.map(Number)
			.sort((a, b) => a - b)
	);
	/** The game, its notes as comments, which puts a dot on their moves in the move list. */
	const tree = $derived.by(() => {
		const tree = gameTree(g.moves);
		let node: MoveNode | undefined = tree.children[0];
		for (let p = 1; node; p++, node = node.children[0]) {
			if (notes[p]?.trim()) node.comment = notes[p];
		}
		return tree;
	});

	async function finish() {
		if (saving) return;
		saving = true;
		if ((await saveNotes()) && (await send(`/review/${review.id}/done`, 'POST'))) {
			await invalidateAll();
		}
		saving = false;
	}

	/** Each side's clock where the board is. */
	const clocks = $derived(clocksAt(g.clocks, g.timeControl, ply));
	/** How long each of the game's moves took. */
	const times = moveTimes(g.clocks, g.timeControl);
	const spent = (p: Path) => (p.length > 0 ? times[p.length - 1] : undefined);

	const day = (d: Date) =>
		d.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
	/** How one of the game's other reviews went, in a few words. */
	function summary(r: PageData['reviews'][number]) {
		if (r.status === 'waiting') return 'being prepared';
		if (r.status === 'archived') return 'archived';
		if (r.status === 'inbox') return 'not finished';
		if (r.found !== null) return `found ${r.found} of ${r.targets} on the first look`;
		return r.notes === 0 ? 'no notes' : `${r.notes} note${r.notes === 1 ? '' : 's'}`;
	}

	const RESULTS = { won: 'Won', lost: 'Lost', drawn: 'Drawn' };
	const result = resultFor(g.result, side);
	const about = $derived(
		[
			result ? RESULTS[result] : 'Unfinished',
			g.timeControl && formatTimeControl(g.timeControl),
			g.playedAt && day(g.playedAt),
			status === 'reviewed' && 'reviewed'
		]
			.filter(Boolean)
			.join(', ')
	);
</script>

<svelte:window onpagehide={() => void saveNotes()} />
<svelte:head><title>Review: {g.white} vs {g.black} · Blunderproof</title></svelte:head>

{#snippet head()}
	<div class="head">
		<div class="title">
			<h1>Your game against {g[opponent]}</h1>
			<p class="meta" role="status">{about}</p>
		</div>
		<div class="controls">
			{#if status === 'inbox'}
				<form method="POST" action="?/archive" use:enhance>
					<button>Archive</button>
				</form>
				{#if data.next}
					<a class="button" href={resolve('/review/[id]', { id: data.next })}>Skip</a>
				{/if}
			{:else}
				{#if review.databaseId}
					<a
						class="button"
						href={resolve('/databases/[id]/games/[game]', { id: review.databaseId, game: g.id })}
					>
						See the analysis
					</a>
				{/if}
				{#if data.next}
					<a class="button primary" href={resolve('/review/[id]', { id: data.next })}>Next game</a>
				{:else}
					<a class="button primary" href={resolve('/inbox')}>Back to Inbox</a>
				{/if}
			{/if}
		</div>
	</div>
{/snippet}

{#snippet player(color: 'white' | 'black')}
	<Player
		{color}
		name={g[color]}
		elo={color === 'white' ? g.whiteElo : g.blackElo}
		clock={clocks && { seconds: clocks[color], running: clocks.running === color }}
	/>
{/snippet}

{#snippet reviewTab()}
	{#if noted.length}
		<ul class="noted" aria-label="Notes">
			{#each noted as p (p)}
				<li class:here={ply === p}>
					<button class="link" onclick={() => (path = mainLine.slice(0, p))}>{moveName(p)}</button>
					{notes[p]}
				</li>
			{/each}
		</ul>
	{:else}
		<p class="muted">No notes yet.</p>
	{/if}
	{#if status === 'reviewed' && !nothing}
		<form method="POST" action="?/again" use:enhance>
			<button>New Review</button>
		</form>
	{/if}
	{#if data.reviews.length}
		<h3>Past reviews</h3>
		<ul class="past">
			{#each data.reviews as r (r.id)}
				<li>
					<a href={resolve('/review/[id]', { id: r.id })}>{day(r.reviewedAt ?? r.addedAt)}</a>
					<span class="muted">· {summary(r)}</span>
				</li>
			{/each}
		</ul>
	{/if}
{/snippet}

<!-- Always there, whichever tab is open and whoever's move it is. -->
{#snippet noteBox()}
	<label class="note">
		<span>
			{#if ply === 0}
				Notes on the game
			{:else}
				Notes on {mine(ply) ? 'your' : 'their'} move <San san={moveName(ply)} />
			{/if}
		</span>
		<textarea
			rows="4"
			value={notes[ply] ?? ''}
			oninput={(e) => setNote(ply, e.currentTarget.value)}
			placeholder={ply === 0 || mine(ply)
				? 'What did you see, fear, plan?'
				: 'What was the idea? Did you see it coming?'}></textarea>
	</label>
	{#if saveError}<p class="error" role="alert">{saveError}</p>{/if}
{/snippet}

<Study
	top={head}
	{tree}
	{path}
	onselect={(p: Path) => (path = p)}
	color={side}
	follow={mainLine}
	bind:tab
	{player}
	{spent}
	notes={reviewTab}
	notesLabel="Review"
	notesFirst={false}
	actions={noteBox}
	finish={status !== 'reviewed' && ply === g.moves.length
		? { label: 'Finish review', onclick: finish }
		: undefined}
/>

<style>
	.head {
		flex: 1;
		min-width: 0;
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-1) var(--space-4);
	}
	.title {
		flex: 1 1 12rem;
		min-width: 0;
	}
	h1,
	.meta {
		margin: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	h1 {
		font-size: var(--text-l);
	}
	.meta {
		max-width: none;
		font-size: var(--text-s);
		color: var(--fg-muted);
	}
	.controls {
		display: flex;
		align-items: center;
		gap: var(--space-2);
	}
	h3 {
		margin: var(--space-3) 0 0;
		font-size: var(--text-m);
	}
	.past {
		margin: 0;
		padding: 0;
		list-style: none;
		display: grid;
		gap: var(--space-1);
		font-size: var(--text-s);
	}
	.note {
		display: grid;
		gap: var(--space-1);
		font-size: var(--text-s);
	}
	.note textarea {
		width: 100%;
		resize: vertical;
	}
	.noted {
		margin: 0;
		padding: 0;
		list-style: none;
		display: grid;
		gap: var(--space-2);
		font-size: var(--text-s);
	}
	.noted li {
		padding-left: var(--space-2);
		border-left: 2px solid transparent;
		white-space: pre-line;
	}
	.noted li.here {
		border-left-color: var(--accent);
	}
	.noted button {
		margin-right: var(--space-2);
	}
</style>
