<script lang="ts">
	import type { StatsRange } from '#lib/accuracy.js';

	/** In place of the tactics, when there are too few analysed games to say anything. */
	interface Props {
		games: number;
		range: StatsRange;
		player: string;
		mine: boolean;
	}
	let { games, range, player, mine }: Props = $props();
	const timed = $derived(range !== 'latest' && range !== 'all');
</script>

<p class="muted">
	{#if timed}
		Tactics take at least 10 analysed games, and this time has {games}.
	{:else}
		Analyse at least 10 games to see the tactics {mine ? 'you find' : `${player} finds`} and miss.
		{#if games > 0}{games} so far.{/if}
	{/if}
</p>

<style>
	p {
		margin: 0;
	}
</style>
