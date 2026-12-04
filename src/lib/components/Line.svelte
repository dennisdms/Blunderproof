<script lang="ts">
	import San from './San.svelte';

	interface Props {
		/** The moves from the initial position. */
		sans: string[];
		/** How many leading moves are context, shown in pencil. */
		muted?: number;
		/** Index of a move to set in bold, e.g. the answer. */
		strong?: number;
	}

	let { sans, muted = 0, strong }: Props = $props();
</script>

<p class="line">
	{#each sans as san, ply (ply)}
		<span class="ply" class:muted={ply < muted} class:strong={ply === strong}>
			{#if ply % 2 === 0}<span class="num">{ply / 2 + 1}.</span>{/if}<San {san} />
		</span>
	{/each}
</p>

<style>
	.line {
		margin: 0;
		font-family: var(--mono);
		font-size: var(--text-s);
		line-height: 1.9;
	}
	.ply {
		white-space: nowrap;
		margin-right: 0.35em;
	}
	.muted {
		color: var(--fg-faint);
	}
	.strong {
		font-weight: 700;
		color: var(--accent);
	}
	.num {
		margin-right: 0.15em;
	}
</style>
