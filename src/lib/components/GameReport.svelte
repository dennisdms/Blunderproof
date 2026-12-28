<script lang="ts">
	import { SYMBOLS, type GameReport } from '#lib/game-report.js';
	import { CLASSES } from '#lib/review.js';
	import EvalGraph from './EvalGraph.svelte';

	/** A game's analysis: a graph of who was winning, each side's accuracy and moves per class. */
	interface Props {
		/** Without one, or for what it doesn't have yet, blurred stand-ins show. */
		report?: GameReport;
		/** Whether what's missing is on its way. */
		loading?: boolean;
		white: string;
		black: string;
		/** The moves, as SAN. */
		sans: string[];
		/** The position on the board, as a ply; undefined in a side line. */
		current: number | undefined;
		onselect: (ply: number) => void;
	}
	let { report, loading = false, white, black, sans, current, onselect }: Props = $props();

	// Made up, to blur: the shape of a game.
	const GHOST_WINS = Array.from(
		{ length: 41 },
		(_, i) => 50 + 9 * Math.sin(i / 3) + (i / 40) * 28 * Math.sin(i / 6)
	);
	const counts = $derived(
		report?.counts ?? CLASSES.map((c) => ({ ...c, white: undefined, black: undefined }))
	);
</script>

{#if report && report.wins[0] !== undefined}
	<EvalGraph
		wins={report.wins}
		labels={report.labels}
		{sans}
		marks={report.flagged}
		{current}
		{onselect}
	/>
{:else}
	<div class="ghost" class:loading inert aria-hidden="true">
		<EvalGraph
			wins={GHOST_WINS}
			labels={[]}
			sans={[]}
			marks={[]}
			current={undefined}
			onselect={() => {}}
		/>
	</div>
{/if}
<!-- The numbers only: what they're of is there to read either way. -->
{#snippet number(value: string | number | undefined, standIn: string | number)}
	{#if value === undefined}
		<span class="ghost" class:loading aria-hidden="true">{standIn}</span>
	{:else}{value}{/if}
{/snippet}
<table>
	<thead>
		<tr>
			<th scope="col"></th>
			<th scope="col" title="White: {white}">{white}</th>
			<th scope="col" title="Black: {black}">{black}</th>
		</tr>
	</thead>
	<tbody>
		<tr class="acc">
			<th scope="row">Accuracy</th>
			<td>{@render number(report?.accuracy?.white.toFixed(1), '80.0')}</td>
			<td>{@render number(report?.accuracy?.black.toFixed(1), '80.0')}</td>
		</tr>
		{#each counts as c (c.id)}
			<tr>
				<th scope="row">
					<span class="class-icon {c.id}" class:grey={!report}>{SYMBOLS[c.id]}</span>
					{c.label}
				</th>
				<td>{@render number(c.white, 5)}</td>
				<td>{@render number(c.black, 5)}</td>
			</tr>
		{/each}
	</tbody>
</table>

<style>
	table {
		width: 100%;
		border-collapse: collapse;
		margin-bottom: var(--space-3);
	}
	th,
	td {
		padding: var(--space-1) var(--space-2);
		text-align: right;
		font-weight: 400;
	}
	thead th {
		font-size: var(--text-xs);
		color: var(--fg-muted);
		max-width: 8rem;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	tbody th {
		text-align: left;
		color: var(--fg-muted);
	}
	/* No color until there's a report. */
	.grey {
		filter: grayscale(1);
		opacity: 0.6;
	}
	tr.acc td {
		font-weight: 600;
		color: var(--fg);
	}
</style>
