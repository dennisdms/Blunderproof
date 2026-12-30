<script lang="ts">
	import { onMount } from 'svelte';
	import { resolve } from '$app/paths';
	import Empty from '#lib/components/Empty.svelte';
	import MiniBoard from '#lib/components/MiniBoard.svelte';
	import NoteIcon from '#lib/components/NoteIcon.svelte';
	import Players from '#lib/components/Players.svelte';
	import San from '#lib/components/San.svelte';
	import Score from '#lib/components/Score.svelte';
	import { formatTimeControl, replay } from '#lib/games.js';
	import { notedAt, noteKey } from '#lib/notes.js';
	import { lastPlace, reviewsHref } from '#lib/place.js';
	import type { PageProps } from './$types';

	/** A finished review at a glance: each note beside the position it's on. */
	let { data }: PageProps = $props();

	const g = $derived(data.game);
	const notes = $derived(data.review.notes);
	const opponent = $derived(g.side === 'white' ? g.black : g.white);
	const positions = $derived(replay(g.moves));

	/** What has a note, in the game's order. One on the whole game is beside how it ended. */
	const noted = $derived(
		[...g.moves.keys(), g.moves.length].flatMap((ply) => {
			const kinds = notedAt(notes, ply);
			if (kinds.length === 0) return [];
			const shown = ply || g.moves.length;
			return {
				ply,
				number: `${Math.ceil(ply / 2)}${ply % 2 === 1 ? '.' : '…'}`,
				san: g.moves[ply - 1],
				fen: positions.fens[shown],
				lastMove: positions.ucis[shown - 1],
				notes: kinds.map((kind) => ({ kind, text: notes[noteKey(ply, kind)].trim() }))
			};
		})
	);

	/** Where you were before the review. */
	// svelte-ignore state_referenced_locally
	let back = $state(reviewsHref(data.review.databaseId));
	onMount(() => (back = lastPlace() ?? back));

	const about = $derived(
		[
			formatTimeControl(g.timeControl),
			data.review.reviewedAt &&
				`Reviewed ${data.review.reviewedAt.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' })}`
		]
			.filter(Boolean)
			.join(' · ')
	);
</script>

<svelte:head><title>Finished review: {g.white} vs {g.black} · Blunderproof</title></svelte:head>

<div class="page">
	<header>
		<h1>Game against {opponent}</h1>
		<div class="actions">
			<a class="button" href={resolve('/review/[id]', { id: data.review.id })}>Edit notes</a>
			<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- a path the app was at -->
			<a class="button primary" href={back}>Done</a>
		</div>
	</header>

	<div class="card game">
		<Players game={g} />
		<Score result={data.result} side={g.side} />
		<span class="about">{about}</span>
	</div>

	<h2>Notes</h2>
	{#if noted.length > 0}
		<ul class="card" aria-label="Notes">
			{#each noted as n (n.ply)}
				<li>
					<span class="board">
						<MiniBoard fen={n.fen} lastMove={n.lastMove} orientation={g.side} />
					</span>
					<div class="text">
						<h3>
							{#if n.ply === 0}Whole game{:else}{n.number} <San san={n.san} />{/if}
						</h3>
						{#each n.notes as note (note.kind)}
							<div class="note">
								{#if note.kind === 'engine'}
									<span class="kind"><NoteIcon kind="engine" />With the engine</span>
								{/if}
								<p>{note.text}</p>
							</div>
						{/each}
					</div>
				</li>
			{/each}
		</ul>
	{:else}
		<Empty icon="reviews" title="No notes">You didn’t write any notes on this game.</Empty>
	{/if}
</div>

<style>
	.page {
		max-width: 56rem;
	}
	header {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-3);
		margin-bottom: var(--space-4);
	}
	h1 {
		margin: 0;
		min-width: 0;
		overflow-wrap: anywhere;
	}
	.actions {
		display: flex;
		gap: var(--space-2);
	}
	.game {
		flex-direction: row;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-3) var(--space-6);
	}
	.about {
		margin-left: auto;
		font-size: var(--text-s);
		color: var(--fg-muted);
	}
	h2 {
		margin-top: var(--space-6);
	}
	ul {
		list-style: none;
		margin: 0;
		padding-block: 0;
	}
	li {
		display: grid;
		grid-template-columns: 13rem minmax(0, 1fr);
		gap: var(--space-6);
		padding: var(--space-4) 0;
	}
	li + li {
		border-top: 1px solid var(--border);
	}
	h3 {
		margin: 0 0 var(--space-2);
		font-size: var(--text-body);
	}
	.note + .note {
		margin-top: var(--space-3);
	}
	.kind {
		display: flex;
		align-items: center;
		gap: 0.375rem;
		font-size: var(--text-xs);
		font-weight: 600;
		color: var(--accent);
	}
	p {
		margin: 0;
		font-size: var(--text-m);
		white-space: pre-wrap;
		overflow-wrap: anywhere;
	}
	@media (max-width: 760px) {
		h1 {
			font-size: var(--text-l);
		}
		.actions {
			width: 100%;
		}
		.actions .button {
			flex: 1;
		}
		.about {
			flex-basis: 100%;
			margin: 0;
		}
		li {
			grid-template-columns: 8rem minmax(0, 1fr);
			gap: var(--space-3);
		}
	}
</style>
