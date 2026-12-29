<script lang="ts">
	import { onDestroy, onMount, tick } from 'svelte';
	import { enhance } from '$app/forms';
	import { invalidateAll } from '$app/navigation';
	import { resolve } from '$app/paths';
	import GameReport from '#lib/components/GameReport.svelte';
	import Player from '#lib/components/Player.svelte';
	import Study from '#lib/components/Study.svelte';
	import { gameReport } from '#lib/game-report.js';
	import { clocksAt, gameTree, moveTimes, replay } from '#lib/games.js';
	import { NoteKeeper } from '#lib/note-keeper.js';
	import { describeNotes, notedAt, noteKey, type NoteKind, type Notes } from '#lib/notes.js';
	import type { StudyTab, Tab } from '#lib/study.js';
	import type { Path } from '#lib/tree.js';
	import type { PageData, SubmitFunction } from './$types';

	/**
	 * One game's review: notes on its moves, first on your own, then with the engine's analysis if
	 * you like. The page starts a new one for each game.
	 */
	let { data }: { data: PageData } = $props();

	// svelte-ignore state_referenced_locally
	const { game: g, review, nothing, bookPlies } = data;
	const side = review.side;
	const mainLine = g.moves.map(() => 0);
	/** A ply's move with its number. */
	const moveName = (ply: number) =>
		`${Math.ceil(ply / 2)}${ply % 2 === 1 ? '.' : '…'} ${g.moves[ply - 1]}`;

	let path = $state<Path>([]);
	let tab = $state<Tab>('moves');
	const ply = $derived(path.length);
	const status = $derived(data.review.status);
	/** The game was reviewed before: cancelling goes back to that, rather than to the inbox. */
	const again = $derived(data.reviews.some((r) => r.status === 'reviewed'));

	/** The Analysis tab's switch: off, nothing of the engine's shows, so your first look is your own. */
	let on = $state(false);
	const report = review.evals && gameReport(replay(g.moves).ucis, review.evals, bookPlies);
	const analysis = $derived(on ? report : undefined);

	/** Whether you're asked about cancelling, which throws the notes away. */
	let cancelling = $state(false);
	/** Whether they're being thrown away, when nothing can be written. */
	let deleting = $state(false);
	let footerEl = $state<HTMLElement>();

	let finishing = $state(false);
	/** Whether the last save of the notes failed; it's tried again. */
	let failing = $state(false);
	/** What went wrong with a button you pressed. */
	let failed = $state<string>();
	const problem = $derived(
		failed ?? (failing ? 'Your notes aren’t saved yet. Trying again…' : undefined)
	);

	async function send(url: string, method: string, body?: unknown) {
		try {
			const res = await fetch(url, {
				method,
				headers: { 'content-type': 'application/json' },
				body: body === undefined ? undefined : JSON.stringify(body),
				// Sent even while the page is closing.
				keepalive: true,
				signal: AbortSignal.timeout(15_000)
			});
			return res.ok;
		} catch {
			return false;
		}
	}

	// Notes by ply and kind, saved a moment after you stop typing, or at once when you leave or finish.
	let notes = $state<Notes>({ ...review.notes });
	const draftKey = `notes:${review.id}`;
	const keeper = new NoteKeeper({
		saved: review.notes,
		current: () => notes,
		send: (all) => send(`/review/${review.id}/notes`, 'PUT', all),
		draft: {
			read: () => localStorage.getItem(draftKey),
			write: (text) => {
				try {
					if (text === undefined) localStorage.removeItem(draftKey);
					else localStorage.setItem(draftKey, text);
				} catch {
					// Storage can be blocked or full; the server still has all but the last edit.
				}
			}
		},
		onfailing: (f) => (failing = f)
	});
	/** What you write is your own until analysis is on, then a second note, beside the first. */
	const writes = $derived<NoteKind>(on ? 'engine' : 'own');
	const key = $derived(noteKey(ply, writes));
	/**
	 * The move's other note, to read: your own while you write with the engine, and the engine one
	 * once the review is finished. Before that it'd give away what turning analysis off hides.
	 */
	const other = $derived(
		on || status === 'reviewed' ? notes[noteKey(ply, on ? 'own' : 'engine')]?.trim() : undefined
	);
	function setNote(text: string) {
		notes[key] = text;
		keeper.changed();
	}
	onMount(() => {
		const kept = keeper.restore();
		if (Object.keys(kept).length === 0) return;
		Object.assign(notes, kept);
		keeper.changed();
	});
	// The page you left for may have loaded before the last note was saved: load it again with it.
	onDestroy(() => void keeper.close().then((saved) => (saved ? invalidateAll() : undefined)));

	const tree = gameTree(g.moves);

	/**
	 * Enter goes on to the next move, to write about each in turn; Shift+Enter starts a new line.
	 * On a touch screen Enter is the only way to start one, and the steps are right by the box.
	 */
	function onEnter(e: KeyboardEvent) {
		if (e.key !== 'Enter' || e.shiftKey || e.isComposing) return;
		if (matchMedia('(pointer: coarse)').matches) return;
		e.preventDefault();
		if (ply < g.moves.length) path = mainLine.slice(0, ply + 1);
	}

	async function finish() {
		if (finishing) return;
		finishing = true;
		failed = undefined;
		if ((await keeper.save()) && (await send(`/review/${review.id}/done`, 'POST'))) {
			await invalidateAll();
		} else failed = 'That wasn’t saved. Check the connection and try again.';
		finishing = false;
	}

	/** Asks about cancelling, or stops asking, keeping the keyboard where the buttons are. */
	async function ask(open: boolean) {
		cancelling = open;
		await tick();
		footerEl?.querySelector<HTMLElement>('[data-focus]')?.focus();
	}

	/** Cancels the review and deletes its notes, with none saved after that. */
	const cancel: SubmitFunction = async () => {
		failed = undefined;
		deleting = true;
		await keeper.discard();
		return async ({ result, update }) => {
			if (result.type === 'redirect') {
				keeper.forget();
				await update();
				return;
			}
			keeper.resume();
			deleting = false;
			failed = 'The review wasn’t cancelled. Check the connection and try again.';
		};
	};

	/** Each side's clock where the board is. */
	const clocks = $derived(clocksAt(g.clocks, g.timeControl, ply));
	/** How long each of the game's moves took. */
	const times = moveTimes(g.clocks, g.timeControl);
	const spent = (p: Path) => (p.length > 0 ? times[p.length - 1] : undefined);

	/** A finished review has nothing to show there once its database is deleted and no game is next. */
	const hasButtons = $derived(
		!cancelling && Boolean(status !== 'reviewed' || review.databaseId || data.next)
	);

	const tabs = $derived<StudyTab[]>([
		{
			id: 'moves',
			label: 'Moves',
			content: (status === 'reviewed' && !nothing) || data.reviews.length ? reviews : undefined
		},
		{ id: 'analysis', label: 'Analysis', content: gameTab }
	]);

	const day = (d: Date) =>
		d.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
	/** How one of the game's other reviews went, in a few words. */
	function summary(r: PageData['reviews'][number]) {
		if (r.status === 'waiting') return 'being prepared';
		if (r.status === 'inbox') return 'not finished';
		return r.notes === 0 ? 'no notes' : describeNotes(r);
	}
</script>

<svelte:window onpagehide={() => keeper.flush()} />
<svelte:head><title>Review: {g.white} vs {g.black} · Blunderproof</title></svelte:head>

<!-- The players are beside the board; this names the page for screen readers. -->
<h1 class="sr-only">Review: {g.white} vs {g.black}</h1>
<p class="sr-only" role="status">{status === 'reviewed' ? 'Game reviewed' : ''}</p>

{#snippet player(color: 'white' | 'black')}
	<Player
		{color}
		name={g[color]}
		elo={color === 'white' ? g.whiteElo : g.blackElo}
		clock={clocks && { seconds: clocks[color], running: clocks.running === color }}
	/>
{/snippet}

{#snippet reviews()}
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

<!-- One box for the note on where the board is: at the start, on the whole game. -->
{#snippet noteBox()}
	<div class="noting">
		{#if other}
			<!-- It scrolls when it's long, so the keyboard has to reach it. -->
			<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
			<div
				class="other"
				role="group"
				aria-label={on ? 'Your own note' : 'With the engine'}
				tabindex="0"
			>
				<span class="kind" aria-hidden="true">
					{on ? 'Your own note' : 'With the engine'}
				</span>{other}
			</div>
		{/if}
		<textarea
			class="note"
			placeholder={on ? 'What did the engine show?' : 'What were you thinking?'}
			readonly={deleting}
			aria-label="{on ? 'Engine note' : 'Note'} on {ply === 0 ? 'the game' : moveName(ply)}"
			value={notes[key] ?? ''}
			oninput={(e) => setNote(e.currentTarget.value)}
			onkeydown={onEnter}></textarea>
	</div>
{/snippet}

{#snippet gameTab()}
	{#if report}
		<div class="report">
			<GameReport
				report={analysis}
				white={g.white}
				black={g.black}
				sans={g.moves}
				current={ply}
				onselect={(p: number) => (path = mainLine.slice(0, p))}
			/>
		</div>
	{/if}
{/snippet}

{#snippet footer()}
	{#if problem}<p class="error wide" role="alert">{problem}</p>{/if}
	{#if cancelling}
		<div class="ask" role="alertdialog" aria-labelledby="ask" bind:this={footerEl}>
			<p class="wide" id="ask">
				Cancel this review? Its notes are deleted{again
					? ', and your earlier review stays.'
					: ' and the game stays in your Inbox.'}
			</p>
			<form method="POST" action="?/cancel" use:enhance={cancel}>
				<button class="danger" disabled={deleting}>Delete notes</button>
			</form>
			<button onclick={() => ask(false)} disabled={deleting} data-focus>Keep reviewing</button>
		</div>
	{/if}
{/snippet}

{#snippet buttons()}
	{#if status === 'inbox'}
		{#if Object.values(notes).some((n) => n.trim())}
			<span bind:this={footerEl}>
				<button onclick={() => ask(true)} data-focus>Cancel</button>
			</span>
		{:else}
			<form method="POST" action="?/cancel" use:enhance={cancel}>
				<button disabled={deleting}>Cancel</button>
			</form>
		{/if}
	{:else if review.databaseId}
		<a
			class="button"
			href={resolve('/databases/[id]/games/[game]', { id: review.databaseId, game: g.id })}
		>
			Open game
		</a>
	{/if}
	<div class="on">
		{#if status !== 'reviewed'}
			<button class="primary" onclick={finish} disabled={finishing}>Save</button>
		{:else if data.next}
			<a class="button primary" href={resolve('/review/[id]', { id: data.next })}>Next game</a>
		{/if}
	</div>
{/snippet}

<Study
	{tree}
	{path}
	onselect={(p: Path) => (path = p)}
	color={side}
	follow={mainLine}
	{tabs}
	bind:tab
	{player}
	{spent}
	noted={(p: Path) => notedAt(notes, p.length)}
	widget={noteBox}
	widgetEmpty={!notes[key]?.trim() && !other}
	footer={cancelling || problem ? footer : undefined}
	buttons={hasButtons ? buttons : undefined}
	engines={data.engines}
	bind:analysisOn={on}
	rememberAnalysis={false}
	evaluation={analysis?.evaluation(ply)}
	mark={analysis?.mark}
/>

<style>
	h3 {
		margin: var(--space-3) 0 0;
		font-size: var(--text-body);
	}
	.past {
		margin: 0;
		padding: 0;
		list-style: none;
		display: grid;
		gap: var(--space-1);
		font-size: var(--text-s);
	}
	.noting {
		display: flex;
		flex-direction: column;
		height: 100%;
	}
	/* The move's other note, over the one being written. */
	.other {
		flex: 0 1 auto;
		max-height: 60%;
		overflow-y: auto;
		padding: var(--space-2) var(--space-3);
		border-bottom: 1px solid var(--border);
		font-size: var(--text-s);
		line-height: 1.4;
		color: var(--fg-muted);
		white-space: pre-wrap;
		overflow-wrap: anywhere;
	}
	.kind {
		margin-right: var(--space-2);
		font-size: var(--text-xs);
		color: var(--fg-faint);
	}
	/* The note is its whole widget, which is what resizes, and shows when it's being written in. */
	.note {
		display: block;
		flex: 1;
		width: 100%;
		min-height: 0;
		padding: 0.6875rem var(--space-3);
		border: none;
		border-radius: 0;
		outline: none;
		background: none;
		resize: none;
	}
	/* On a phone nothing resizes it: a line to start with, it grows with what's written. */
	@media (max-width: 760px) {
		.noting {
			height: auto;
		}
		.other {
			max-height: 6rem;
			padding-inline: var(--space-4);
		}
		.note {
			field-sizing: content;
			flex: none;
			min-height: 3rem;
			max-height: 12rem;
			padding: 0.75rem var(--space-4);
			font-size: var(--text-body);
			line-height: 1.4;
		}
	}
	.note::placeholder {
		color: var(--fg-faint);
	}
	.report {
		display: grid;
		gap: var(--space-2);
		font-size: var(--text-s);
	}
	.wide {
		flex-basis: 100%;
	}
	.ask {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2);
	}
	/* What goes on from here, at the right end. */
	.on {
		display: flex;
		gap: var(--space-2);
		margin-left: auto;
	}
</style>
