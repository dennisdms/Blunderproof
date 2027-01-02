<script lang="ts">
	import SplitBar from '#lib/components/SplitBar.svelte';
	import type { Motif } from '#lib/server/database-tactics.js';
	import { KINDS, type TacticKind } from '#lib/tactics.js';
	import type { Way } from './ways';

	/** Each kind of tactic: how many you found, either side missed, and were played against you. */
	interface Props {
		motifs: Motif[];
		/** Shows the positions behind a number. */
		onpick?: (kind: TacticKind, way: Way) => void;
	}
	let { motifs, onpick }: Props = $props();
	const WAYS = ['missed', 'allowed'] as const;
</script>

<table>
	<thead>
		<tr>
			<th scope="col">Motif</th>
			<td class="bar"></td>
			<th scope="col">Found</th>
			<th scope="col" class="even">Missed</th>
			<th scope="col" class="bad">Allowed</th>
		</tr>
	</thead>
	<tbody>
		{#each motifs as m (m.kind)}
			<tr>
				<th scope="row">{KINDS[m.kind].label}</th>
				<td class="bar">
					<SplitBar good={m.found} even={[m.missed - m.spared, m.spared]} bad={m.allowed} />
				</td>
				<td>{m.found}</td>
				{#each WAYS as way (way)}
					<td>
						{#if onpick}
							<button
								aria-label="{KINDS[m.kind].label} {way}: {m[way]}. See the positions"
								onclick={() => onpick(m.kind, way)}
							>
								{m[way]}
							</button>
						{:else}{m[way]}{/if}
					</td>
				{/each}
			</tr>
		{/each}
	</tbody>
</table>

<style>
	table {
		width: 100%;
		border-collapse: collapse;
		font-size: var(--text-s);
		font-variant-numeric: tabular-nums;
	}
	th,
	td {
		width: 5.5rem;
		padding: 0;
		text-align: right;
		color: var(--fg-muted);
	}
	thead th {
		padding-bottom: var(--space-1);
		font-weight: 500;
	}
	tbody tr > * {
		height: var(--tap);
		border-top: 1px solid var(--border);
	}
	:is(th, td):first-child {
		width: 10rem;
		text-align: left;
	}
	tbody th {
		font-weight: 600;
		color: var(--fg);
	}
	.bar {
		width: auto;
	}
	/* Which colour each is in the bars. */
	thead th:not(:first-child)::before {
		content: '';
		display: inline-block;
		width: 0.5rem;
		height: 0.5rem;
		margin-right: 0.375rem;
		border-radius: 2px;
		background: var(--accent);
	}
	thead th.even:not(:first-child)::before {
		background: var(--fg-faint);
	}
	thead th.bad:not(:first-child)::before {
		background: var(--lost);
	}
	button {
		width: 100%;
		justify-content: flex-end;
		padding: 0;
		border: 0;
		background: none;
		font: inherit;
		text-align: right;
		color: inherit;
	}
	button:hover {
		background: none;
		color: var(--accent);
	}
	/* The bar goes under the rest of its row. */
	@media (max-width: 760px) {
		tr {
			display: grid;
			grid-template-columns: minmax(0, 1fr) 3.75rem repeat(2, 4.5rem);
			align-items: center;
		}
		tbody tr {
			padding-bottom: var(--space-3);
			border-top: 1px solid var(--border);
		}
		tr > :is(th, td) {
			width: auto;
			border: 0;
		}
		tbody tr > :not(.bar) {
			display: flex;
			align-items: center;
			justify-content: flex-end;
		}
		tbody tr > th:first-child {
			justify-content: flex-start;
		}
		.bar {
			grid-row: 2;
			grid-column: 1 / -1;
			height: auto;
		}
		thead .bar {
			display: none;
		}
	}
</style>
