<script lang="ts">
	import { onDestroy, onMount, tick } from 'svelte';
	import { enhance } from '$app/forms';
	import { invalidateAll } from '$app/navigation';
	import { resolve } from '$app/paths';
	import Back from '#lib/components/Back.svelte';
	import GameReport from '#lib/components/GameReport.svelte';
	import NoteIcon from '#lib/components/NoteIcon.svelte';
	import Player from '#lib/components/Player.svelte';
	import Study from '#lib/components/Study.svelte';
	import { gameReport } from '#lib/game-report.js';
	import { clocksAt, gameTree, moveTimes, replay } from '#lib/games.js';
	import { commonPrefix } from '#lib/lines.js';
	import { NoteKeeper } from '#lib/note-keeper.js';
	import { describeNotes, notedAt, noteKey, type NoteKind, type Notes } from '#lib/notes.js';
	import { reviewsHref } from '#lib/place.js';
	import { asLeft, leaveFor } from '#lib/trail.svelte.js';
	import type { StudyTab, Tab } from '#lib/study.js';
	import { addMove, type Path, type Tree } from '#lib/tree.js';
	import type { Move } from 'chessops/types';
	import type { PageData, SubmitFunction } from './$types';

	/**
	 * One game's review: notes on its moves, first on your own, then with the engine's analysis if
	 * you like. The page starts a new one for each game.
	 */
	let { data }: { data: PageData } = $props();

	// svelte-ignore state_referenced_locally
	const { game: g, review, bookPlies } = data;
	const side = review.side;
	const mainLine = g.moves.map(() => 0);
	/** A ply's move with its number. */
	const moveName = (ply: number) =>
		`${Math.ceil(ply / 2)}${ply % 2 === 1 ? '.' : '…'} ${g.moves[ply - 1]}`;

	let path = $state<Path>([]);
	let tab = $state<Tab>('moves');
	/** The game's move on the board, or the one a side line left from: notes there are on that. */
	const ply = $derived(commonPrefix(path, mainLine).length);
	const inGame = $derived(path.length === ply);
	const status = $derived(data.review.status);
	/** The game was reviewed before: cancelling goes back to that, rather than to the inbox. */
	const again = $derived(data.reviews.some((r) => r.status === 'reviewed'));

	/** The Analysis tab's switch: off, nothing of the engine's shows, so your first look is your own. */
	let on = $state(false);
	const report = review.evals && gameReport(replay(g.moves).ucis, review.evals, bookPlies);
	const analysis = $derived(on ? report : undefined);

	/** Whether you're asked about discarding the review, which throws the notes away. */
	let discarding = $state(false);
	/** Whether they're being thrown away, when nothing can be written. */
	let deleting = $state(false);
	let menu = $state<HTMLElement>();
	let keep = $state<HTMLElement>();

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
	const written = $derived(Object.values(notes).some((n) => n.trim()));
	const draftKey = `notes:${review.id}`;
	const keeper = new NoteKeeper({
		saved: review.notes,
		current: () => notes,
		send: (changes) => send(`/review/${review.id}/notes`, 'PATCH', changes),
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
	/** The notes in the box, your own always over the engine one, whichever is being written. */
	const shown = $derived<NoteKind[]>(other ? ['own', 'engine'] : [writes]);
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
	/** Shows notes written elsewhere meanwhile, as by an app connected over MCP. */
	async function refresh() {
		await invalidateAll();
		Object.assign(notes, keeper.load(data.review.notes));
	}
	// The page you left for may have loaded before the last note was saved: load it again with it.
	onDestroy(() => void keeper.close().then((saved) => (saved ? invalidateAll() : undefined)));

	// Moves played on the board are side lines to try things out, not saved.
	let tree = $state.raw<Tree>(gameTree(g.moves));
	function play(move: Move) {
		({ tree, path } = addMove(tree, path, move));
	}

	// Coming back to the review is to the position you left, side lines and all.
	asLeft(
		`review:${review.id}`,
		() => ({ tree, path: $state.snapshot(path), tab, on }),
		(left) => ({ tree, path, tab, on } = left)
	);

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

	/** Saves the notes, marks the review finished if it wasn't, and goes to its own page. */
	async function finish() {
		if (finishing) return;
		finishing = true;
		failed = undefined;
		if ((await keeper.save()) && (await send(`/review/${review.id}/done`, 'POST'))) {
			await leaveFor(resolve('/review/[id]/finished', { id: review.id }));
		} else failed = 'That wasn’t saved. Check the connection and try again.';
		finishing = false;
	}

	/** Asks about discarding, in the menu, with the keyboard on the way back. */
	async function ask() {
		discarding = true;
		await tick();
		keep?.focus();
	}

	/** Cancels the review and deletes its notes, with none saved after that. */
	const cancel: SubmitFunction = async () => {
		failed = undefined;
		deleting = true;
		await keeper.discard();
		return async ({ result }) => {
			if (result.type === 'redirect') {
				keeper.forget();
				await leaveFor(result.location);
				return;
			}
			keeper.resume();
			deleting = false;
			menu?.hidePopover();
			failed = 'The review wasn’t discarded. Check the connection and try again.';
		};
	};

	/** Each side's clock where the board is, or where a side line left the game. */
	const clocks = $derived(clocksAt(g.clocks, g.timeControl, ply));
	/** How long each of the game's moves took. */
	const times = moveTimes(g.clocks, g.timeControl);
	const isGame = (p: Path) => p.length <= g.moves.length && p.every((i) => i === 0);
	const spent = (p: Path) => (p.length > 0 && isGame(p) ? times[p.length - 1] : undefined);

	const tabs = $derived<StudyTab[]>([
		{
			id: 'moves',
			label: 'Moves',
			content: data.reviews.length ? reviews : undefined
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

<svelte:window onpagehide={() => keeper.flush()} onfocus={refresh} />
<svelte:head><title>Review: {g.white} vs {g.black} · Blunderproof</title></svelte:head>

<!-- The players are beside the board; this names the page for screen readers. -->
<h1 class="sr-only">Review: {g.white} vs {g.black}</h1>

{#snippet player(color: 'white' | 'black')}
	<Player
		{color}
		name={g[color]}
		elo={color === 'white' ? g.whiteElo : g.blackElo}
		clock={clocks && { seconds: clocks[color], running: inGame && clocks.running === color }}
		lead={color === side ? undefined : back}
	/>
{/snippet}

<!-- In the bar over the board, so it takes no room of its own. -->
{#snippet back()}
	{#if status === 'reviewed'}
		<Back href={reviewsHref(review.databaseId)} label="Database" />
	{:else}
		<Back href={resolve('/inbox')} label="Inbox" />
	{/if}
{/snippet}

{#snippet reviews()}
	<h3>Past reviews</h3>
	<ul class="past">
		{#each data.reviews as r (r.id)}
			<li>
				<a
					href={r.status === 'reviewed'
						? resolve('/review/[id]/finished', { id: r.id })
						: resolve('/review/[id]', { id: r.id })}
				>
					{day(r.reviewedAt ?? r.addedAt)}
				</a>
				<span class="muted">· {summary(r)}</span>
			</li>
		{/each}
	</ul>
{/snippet}

<!--
	One box for the notes on where the board is: at the start, on the whole game. Each kind has its
	own part, the engine one tinted and with the icon it has in the moves.
-->
{#snippet noteBox()}
	<div class="noting">
		{#each shown as kind (kind)}
			{@const label = kind === 'own' ? 'On your own' : 'With the engine'}
			<div class="part {kind}" class:written={kind === writes}>
				<!-- Your own note alone needs no name: there's nothing to tell it from. -->
				{#if other || kind === 'engine'}
					<span class="kind" aria-hidden="true"><NoteIcon {kind} />{label}</span>
				{/if}
				{#if kind === writes}
					<textarea
						class="note"
						placeholder={on ? 'What did the engine show?' : 'What were you thinking?'}
						readonly={deleting}
						aria-label="{on ? 'Engine note' : 'Note'} on {ply === 0 ? 'the game' : moveName(ply)}"
						value={notes[key] ?? ''}
						oninput={(e) => setNote(e.currentTarget.value)}
						onkeydown={onEnter}></textarea>
				{:else}
					<!-- It scrolls when it's long, so the keyboard has to reach it. -->
					<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
					<div class="other" role="group" aria-label={label} tabindex="0">{other}</div>
				{/if}
			</div>
		{/each}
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
				current={inGame ? ply : undefined}
				onselect={(p: number) => (path = mainLine.slice(0, p))}
			/>
		</div>
	{/if}
{/snippet}

{#snippet footer()}
	<p class="error" role="alert">{problem}</p>
{/snippet}

{#snippet openGame(databaseId: string)}
	<a class="button" href={resolve('/databases/[id]/games/[game]', { id: databaseId, game: g.id })}>
		Open game
	</a>
{/snippet}

<!-- Your notes save themselves, so all that's left is to finish; what throws them away is in the menu. -->
{#snippet toolbar()}
	{#if status !== 'reviewed'}
		<button
			class="more"
			popovertarget="review-menu"
			aria-label="Review options"
			title="Review options"
		>
			<svg viewBox="0 0 24 24" aria-hidden="true">
				<circle cx="5" cy="12" r="1.75" /><circle cx="12" cy="12" r="1.75" />
				<circle cx="19" cy="12" r="1.75" />
			</svg>
		</button>
		<div
			class="menu glass"
			class:asking={discarding}
			id="review-menu"
			popover
			bind:this={menu}
			ontoggle={(e) => {
				if (e.newState === 'closed') discarding = false;
			}}
		>
			{#if discarding}
				<div role="alertdialog" aria-labelledby="ask">
					<p id="ask">
						Discard this review? Its notes are deleted{again
							? ', and your earlier review stays.'
							: ' and the game stays in your Inbox.'}
					</p>
					<div class="answers">
						<button onclick={() => menu?.hidePopover()} disabled={deleting} bind:this={keep}>
							Keep reviewing
						</button>
						<form method="POST" action="?/cancel" use:enhance={cancel}>
							<button class="danger" disabled={deleting}>Delete notes</button>
						</form>
					</div>
				</div>
			{:else}
				{#if review.databaseId}{@render openGame(review.databaseId)}{/if}
				<!-- With nothing written there's nothing to ask about. -->
				{#if written}
					<button class="danger" onclick={ask}>Discard review…</button>
				{:else}
					<form method="POST" action="?/cancel" use:enhance={cancel}>
						<button class="danger" disabled={deleting}>Discard review</button>
					</form>
				{/if}
			{/if}
		</div>
	{:else if review.databaseId}
		{@render openGame(review.databaseId)}
	{/if}
	<button class="primary" onclick={finish} disabled={finishing}>
		{status === 'reviewed' ? 'Done' : 'Finish'}
	</button>
{/snippet}

<Study
	{tree}
	{path}
	onselect={(p: Path) => (path = p)}
	color={side}
	follow={mainLine}
	game
	onmove={play}
	{tabs}
	bind:tab
	{player}
	{spent}
	noted={(p: Path) => (isGame(p) ? notedAt(notes, p.length) : [])}
	widget={noteBox}
	widgetEmpty={!notes[key]?.trim() && !other}
	footer={problem ? footer : undefined}
	{toolbar}
	engines={data.engines}
	bind:analysisOn={on}
	rememberAnalysis={false}
	evaluation={analysis?.evaluation(inGame ? ply : undefined)}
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
		container-type: size;
	}
	.part {
		display: flex;
		flex-direction: column;
		flex: 0 1 auto;
		min-height: 0;
		max-height: 50%;
	}
	/* The one being written has the rest of the box, which is what resizes. */
	.part.written {
		flex: 1;
		max-height: none;
	}
	.part.engine {
		background: color-mix(in srgb, var(--accent) 9%, transparent);
	}
	.part + .part {
		border-top: 1px solid var(--border-strong);
	}
	.kind {
		flex: none;
		display: flex;
		align-items: center;
		gap: 0.375rem;
		padding: var(--space-2) var(--space-3) 0;
		font-size: var(--text-xs);
		font-weight: 600;
		line-height: 1.3;
		color: var(--fg-muted);
	}
	.engine > .kind {
		color: var(--accent);
	}
	.other,
	.note {
		padding: 0.6875rem var(--space-3);
		font-size: var(--text-m);
		line-height: 1.4;
	}
	.kind + .other,
	.kind + .note {
		padding-top: 0.1875rem;
		padding-bottom: var(--space-2);
	}
	.other {
		min-height: 0;
		overflow-y: auto;
		color: var(--fg-muted);
		white-space: pre-wrap;
		overflow-wrap: anywhere;
	}
	.other:focus-visible {
		outline-offset: -2px;
	}
	/* The box itself shows when it's being written in. */
	.note {
		display: block;
		flex: 1;
		width: 100%;
		min-height: 0;
		border: none;
		border-radius: 0;
		outline: none;
		background: none;
		resize: none;
	}
	/* While the box is one line, there's room for the placeholder only, which says as much. */
	@container (max-height: 3.5rem) {
		.kind {
			display: none;
		}
		.kind + .note {
			padding-block: 0.6875rem;
		}
	}
	/* On a phone nothing resizes it: a line to start with, it grows with what's written. */
	@media (max-width: 760px) {
		.noting {
			height: auto;
			container-type: normal;
			/* The tint keeps to the box's corners, inside its border. */
			border-radius: calc(var(--radius-l) - 1px);
			overflow: hidden;
		}
		.part,
		.part.written {
			flex: none;
			max-height: none;
		}
		.kind {
			padding-inline: var(--space-4);
		}
		.other,
		.note {
			padding-inline: var(--space-4);
			font-size: var(--text-body);
		}
		.other {
			max-height: 6rem;
		}
		.note {
			field-sizing: content;
			flex: none;
			min-height: 3rem;
			max-height: 12rem;
			padding-block: 0.75rem;
		}
		.kind + .note {
			min-height: 2.5rem;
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
	.more {
		anchor-name: --review-menu;
		border-color: transparent;
		background: none;
	}
	.more svg {
		width: 1.125rem;
		height: 1.125rem;
		fill: currentColor;
	}
	.menu {
		width: max-content;
		padding: var(--space-1);
		font-size: var(--text-m);
	}
	.menu:popover-open:not(.asking) {
		display: grid;
	}
	.menu:not(.asking) :is(button, .button) {
		justify-content: flex-start;
		width: 100%;
		border-color: transparent;
		border-radius: calc(var(--radius-l) - var(--space-1));
		background: none;
	}
	.menu:not(.asking) :is(button, .button):hover {
		background: rgb(255 255 255 / 0.1);
	}
	.menu.asking {
		width: min(21rem, 100vw - 2 * var(--space-4));
		padding: var(--space-4);
	}
	.menu p {
		margin: 0 0 var(--space-3);
	}
	.answers {
		display: flex;
		flex-wrap: wrap;
		justify-content: flex-end;
		gap: var(--space-2);
	}
	/* Under its button; in the middle of the window where a browser can't place it there. */
	@supports (position-area: bottom) {
		.menu {
			position-anchor: --review-menu;
			position-area: bottom span-left;
			position-try-fallbacks: flip-inline, flip-block;
			inset: auto;
			margin: var(--space-1) 0;
		}
	}
</style>
