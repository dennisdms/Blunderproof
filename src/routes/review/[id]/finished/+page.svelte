<script lang="ts">
	import { onMount } from 'svelte';
	import { resolve } from '$app/paths';
	import Back from '#lib/components/Back.svelte';
	import Empty from '#lib/components/Empty.svelte';
	import MiniBoard from '#lib/components/MiniBoard.svelte';
	import NoteIcon from '#lib/components/NoteIcon.svelte';
	import Players from '#lib/components/Players.svelte';
	import San from '#lib/components/San.svelte';
	import Score from '#lib/components/Score.svelte';
	import { formatTimeControl, replay } from '#lib/games.js';
	import { notedAt, noteKey } from '#lib/notes.js';
	import { atGame, lastPlace, placeName, reviewsHref } from '#lib/place.js';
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
				number: numberOf(ply),
				san: g.moves[ply - 1],
				fen: positions.fens[shown],
				lastMove: positions.ucis[shown - 1],
				notes: kinds.map((kind) => ({ kind, text: notes[noteKey(ply, kind)].trim() }))
			};
		})
	);

	const OUTCOMES = { taken: 'Taken', missed: 'They missed it', over: 'The game ended' };
	const numberOf = (ply: number) => `${Math.ceil(ply / 2)}${ply % 2 === 1 ? '.' : '…'}`;
	const capitalized = (s: string) => s[0].toUpperCase() + s.slice(1);

	/** Where you were before the review. */
	// svelte-ignore state_referenced_locally
	let back = $state(reviewsHref(data.review.databaseId));
	onMount(() => (back = atGame(lastPlace() ?? back, data.review.gameId)));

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
	<div class="top"><Back href={back} label={placeName(back)} floating /></div>
	<header>
		<h1>Game against {opponent}</h1>
		<div class="actions">
			<a class="button" href={resolve('/review/[id]', { id: data.review.id })}>Edit notes</a>
			{#if data.review.databaseId}
				<a
					class="button primary"
					href={resolve('/databases/[id]/games/[game]', {
						id: data.review.databaseId,
						game: data.review.gameId
					})}
				>
					Open game
				</a>
			{/if}
		</div>
	</header>

	<div class="card game">
		<Players game={g} />
		<Score result={data.result} side={g.side} />
		<span class="about">{about}</span>
	</div>

	<h2 id="hung">Hung pieces</h2>
	<div class="card hung">
		{#if data.hung?.length}
			<table aria-labelledby="hung">
				<thead>
					<tr>
						<th scope="col">Your move</th>
						<th scope="col">Piece</th>
						<th scope="col">Could be taken</th>
						<th scope="col">What happened</th>
					</tr>
				</thead>
				<tbody>
					{#each data.hung as h (h.ply)}
						<tr>
							<th scope="row">{numberOf(h.ply)} <San san={g.moves[h.ply - 1]} /></th>
							<td>
								<span class="piece">
									<span class="cg-wrap" aria-hidden="true">
										<piece class="{h.role} {g.side}"></piece>
									</span>
									<span>
										{capitalized(h.role)} on {h.square}
										<small>{h.fresh ? 'Hung by this move' : 'Already hanging'}</small>
									</span>
								</span>
							</td>
							<td><San san={h.capture} /></td>
							<td class:muted={h.outcome !== 'taken'}>{OUTCOMES[h.outcome]}</td>
						</tr>
					{/each}
				</tbody>
			</table>
		{:else if !data.hung}
			<p class="muted">Analyse the game again to see the pieces you left hanging.</p>
		{:else}
			<p class="muted">You didn’t leave any pieces hanging.</p>
		{/if}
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
	/* On a phone only: the way back, left of the title, and over the notes as they scroll. */
	.top {
		display: none;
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
	table {
		width: 100%;
		border-collapse: collapse;
		font-size: var(--text-m);
	}
	th,
	td {
		padding: var(--space-3) var(--space-3) var(--space-3) 0;
		text-align: left;
		font-weight: 400;
	}
	tbody tr {
		border-top: 1px solid var(--border);
	}
	thead th {
		padding-top: 0;
		font-size: var(--text-xs);
		color: var(--fg-muted);
	}
	tbody th {
		font-weight: 600;
		white-space: nowrap;
	}
	tbody tr:last-child > * {
		padding-bottom: 0;
	}
	.piece {
		display: flex;
		align-items: center;
		gap: var(--space-2);
	}
	.piece .cg-wrap {
		flex: none;
		width: 2rem;
		height: 2rem;
	}
	piece {
		display: block;
		position: static;
		width: 100%;
		height: 100%;
		background-size: cover;
	}
	small {
		display: block;
		font-size: var(--text-xs);
		color: var(--fg-muted);
	}
	.muted {
		color: var(--fg-muted);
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
		.top {
			position: sticky;
			z-index: 10;
			top: calc(var(--space-2) + env(safe-area-inset-top, 0px));
			display: flex;
			height: var(--tap);
			margin: calc(-1 * var(--space-2)) 0 calc(-1 * var(--tap));
			pointer-events: none;
		}
		.top > :global(.back) {
			pointer-events: auto;
		}
		header {
			margin-top: calc(-1 * var(--space-2));
		}
		h1 {
			display: flex;
			align-items: center;
			min-height: var(--tap);
			margin-left: calc(var(--tap) + var(--space-3));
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
		.piece .cg-wrap {
			display: none;
		}
		th,
		td {
			padding-right: var(--space-2);
			font-size: var(--text-s);
		}
		li {
			grid-template-columns: 8rem minmax(0, 1fr);
			gap: var(--space-3);
		}
	}
</style>
