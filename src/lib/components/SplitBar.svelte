<script lang="ts">
	/**
	 * How something splits, as a thin bar: what went well (won, found), what was neither (drawn,
	 * missed), what went badly (lost, allowed), and the rest. The numbers go beside it, for everyone:
	 * the bar itself is hidden from screen readers.
	 */
	interface Props {
		good?: number;
		/** As two numbers, yours and theirs, it has a black line between them. */
		even?: number | [yours: number, theirs: number];
		bad?: number;
		rest?: number;
	}
	let { good = 0, even = 0, bad = 0, rest = 0 }: Props = $props();
	const sides = $derived(Array.isArray(even) ? even : undefined);
	const parts = $derived(
		(
			[
				['good', good],
				['even', sides ? sides[0] : (even as number)],
				['line', sides?.some((n) => n > 0) ? 1 : 0],
				['even', sides ? sides[1] : 0],
				['bad', bad],
				['rest', rest]
			] as const
		).filter(([, n]) => n > 0)
	);
</script>

<span class="split" aria-hidden="true">
	{#each parts as [part, n], i (i)}
		<span class={part} style:flex-grow={part === 'line' ? undefined : n}></span>
	{/each}
</span>

<style>
	.split {
		display: flex;
		gap: 2px;
		height: 6px;
		border-radius: 3px;
		overflow: hidden;
	}
	.good {
		background: var(--accent);
	}
	.even {
		background: var(--fg-faint);
	}
	/* In place of the gap. */
	.line {
		flex: none;
		width: 4px;
		margin-inline: -2px;
		background: #000;
	}
	.bad {
		background: var(--lost);
	}
	.rest {
		background: var(--bg-hover);
	}
</style>
