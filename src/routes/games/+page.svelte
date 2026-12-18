<script lang="ts">
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import { formatTimeControl } from '#lib/games.js';
	import type { PageProps } from './$types';
	import Players from './Players.svelte';

	let { data, form }: PageProps = $props();

	const sources: Record<string, string> = { pgn: 'PGN', chesscom: 'Chess.com' };
	const results: Record<string, string> = { '1-0': '1–0', '0-1': '0–1', '1/2-1/2': '½–½' };
	const date = (d: Date | null) =>
		d ? d.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' }) : '—';
</script>

{#snippet player(name: string, elo: number | null, you: boolean)}
	<span class:you>{name}</span>{#if elo}<span class="elo">{elo}</span>{/if}
{/snippet}

<div class="page">
	<h1>Games</h1>

	<div class="filters">
		<!-- One form, so the player filter is kept when switching between Mine and All. -->
		<form method="GET" role="search">
			<!-- Enter in the search box submits the first button: this one, keeping the current view. -->
			<button class="default" name="show" value={data.show} tabindex="-1" aria-hidden="true">
				Filter
			</button>
			<div class="show" role="group" aria-label="Show">
				<button name="show" value="mine" aria-pressed={data.show === 'mine'}>Mine</button>
				<button name="show" value="all" aria-pressed={data.show === 'all'}>All</button>
			</div>
			<input
				type="search"
				name="player"
				value={data.player}
				placeholder="Player"
				aria-label="Filter by player"
			/>
		</form>
		<span class="count muted">{data.total} game{data.total === 1 ? '' : 's'}</span>
	</div>

	{#if data.show === 'mine' && data.accounts === 0}
		<p class="muted">
			Add the names you play under in <a href={resolve('/settings')}>Settings</a> to see which games are
			yours.
		</p>
	{:else if data.games.length === 0}
		<p class="muted">
			{data.total === 0 && !data.player && data.show === 'all'
				? 'No games yet. Import a player’s games or paste PGN below.'
				: 'No games match.'}
		</p>
	{:else}
		<div class="panel">
			<table>
				<thead>
					<tr>
						<th scope="col">Date</th>
						<th scope="col">White</th>
						<th scope="col">Black</th>
						<th scope="col">Result</th>
						<th scope="col">Time</th>
						<th scope="col">Source</th>
					</tr>
				</thead>
				<tbody>
					{#each data.games as g (g.id)}
						<tr>
							<td><a href={resolve('/games/[id]', { id: g.id })}>{date(g.playedAt)}</a></td>
							<td>{@render player(g.white, g.whiteElo, g.mine && g.side === 'white')}</td>
							<td>{@render player(g.black, g.blackElo, g.mine && g.side === 'black')}</td>
							<td class="mono">{results[g.result] ?? g.result}</td>
							<td class="mono">{formatTimeControl(g.timeControl)}</td>
							<td class="muted">{sources[g.source] ?? g.source}</td>
						</tr>
					{/each}
				</tbody>
			</table>
		</div>
		{#if data.pages > 1}
			<form class="pages" method="GET" aria-label="Pages">
				<input type="hidden" name="show" value={data.show} />
				{#if data.player}<input type="hidden" name="player" value={data.player} />{/if}
				{#if data.page > 1}
					<button class="link" name="page" value={data.page - 1}>Newer</button>
				{/if}
				<span class="muted">Page {data.page} of {data.pages}</span>
				{#if data.page < data.pages}
					<button class="link" name="page" value={data.page + 1}>Older</button>
				{/if}
			</form>
		{/if}
	{/if}

	<Players players={data.players} sites={data.sites} yours={data.yours} />

	<section aria-labelledby="import">
		<h2 id="import">Import PGN</h2>
		<form
			class="panel import"
			method="POST"
			action="?/import"
			enctype="multipart/form-data"
			use:enhance
		>
			<p class="muted hint">
				Paste one or more games, or choose a .pgn file. Games already here are skipped.
			</p>
			<textarea name="pgn" rows="6" aria-label="PGN" placeholder="1. e4 e5 2. Nf3 Nc6 *"></textarea>
			<input type="file" name="file" accept=".pgn,text/plain" aria-label="PGN file" />
			<div><button class="primary">Import PGN</button></div>
		</form>

		{#if form?.error}<p class="error" role="alert">{form.error}</p>{/if}
		{#if form && 'imported' in form}
			<p role="status">
				Imported {form.imported} game{form.imported === 1 ? '' : 's'}{#if form.known}; {form.known}
					already here{/if}.
			</p>
		{/if}
		{#if form?.errors?.length}
			<div class="error" role="alert">
				<p>Skipped:</p>
				<ul>
					{#each form.errors as e (e)}<li>{e}</li>{/each}
				</ul>
			</div>
		{/if}
	</section>
</div>

<style>
	.page {
		max-width: 64rem;
	}
	.filters {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-4);
		margin-bottom: var(--space-4);
	}
	.show {
		display: flex;
		align-self: center;
		border: 1px solid var(--border-strong);
		border-radius: var(--radius);
		overflow: hidden;
		font-size: var(--text-s);
	}
	/* Not shown, but still the form's default button. */
	.default {
		position: absolute;
		width: 1px;
		height: 1px;
		padding: 0;
		border: 0;
		overflow: hidden;
		clip-path: inset(50%);
	}
	form[role='search'] {
		display: flex;
		gap: var(--space-4);
	}
	.show button {
		border: none;
		border-radius: 0;
		background: none;
		color: var(--fg-muted);
	}
	.show button[aria-pressed='true'] {
		background: var(--bg-raised);
		color: var(--fg);
	}
	.count {
		margin-left: auto;
		font-size: var(--text-s);
	}
	.panel {
		border: 1px solid var(--border);
		border-radius: var(--radius);
		background: var(--bg-panel);
		overflow: hidden;
	}
	table {
		border-collapse: collapse;
		width: 100%;
	}
	th {
		text-align: left;
		font-family: var(--mono);
		font-size: var(--text-xs);
		font-weight: 500;
		letter-spacing: 0.06em;
		text-transform: uppercase;
		color: var(--fg-faint);
		padding: var(--space-2) var(--space-4);
		background: var(--bg-deep);
		border-bottom: 1px solid var(--border);
	}
	td {
		padding: var(--space-2) var(--space-4);
		border-bottom: 1px solid var(--border);
		vertical-align: baseline;
		white-space: nowrap;
	}
	tbody tr:last-child td {
		border-bottom: none;
	}
	tbody tr:hover {
		background: var(--bg-raised);
	}
	.you {
		font-weight: 600;
	}
	.elo {
		margin-left: var(--space-2);
		font-family: var(--mono);
		font-size: var(--text-xs);
		color: var(--fg-faint);
	}
	.mono {
		font-family: var(--mono);
		font-size: var(--text-s);
	}
	.pages {
		display: flex;
		align-items: baseline;
		gap: var(--space-4);
		justify-content: center;
		margin-top: var(--space-3);
		font-size: var(--text-s);
	}
	section {
		max-width: 40rem;
	}
	.import {
		display: grid;
		gap: var(--space-3);
		padding: var(--space-4);
	}
	.hint {
		font-size: var(--text-s);
		margin: 0;
	}
	ul {
		margin: 0;
		padding-left: var(--space-6);
	}
	@media (max-width: 560px) {
		th:nth-child(5),
		td:nth-child(5),
		th:nth-child(6),
		td:nth-child(6) {
			display: none;
		}
		th,
		td {
			padding-inline: var(--space-2);
		}
	}
</style>
