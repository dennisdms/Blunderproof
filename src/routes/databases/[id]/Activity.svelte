<script lang="ts">
	import Calendar from '#lib/components/Calendar.svelte';
	import type { PageData } from './$types';

	/** Games played on each day of the last year, whatever time the other stats cover. */
	let { days }: { days: NonNullable<PageData['stats']>['activity'] } = $props();

	const total = $derived(days.reduce((sum, d) => sum + d.count, 0));
	const active = $derived(days.filter((d) => d.count > 0).length);
	const games = $derived(`${total} ${total === 1 ? 'game' : 'games'}`);
	let pointed = $state<string>();
</script>

<section class="card" aria-labelledby="activity">
	<header>
		<h2 id="activity">Activity</h2>
		<span class="muted">{pointed ?? `${games} in the last year`}</span>
	</header>
	<!-- Too narrow for a year, it scrolls, starting from today: a reversed row begins at its end. -->
	<div class="scroll">
		<div class="year">
			<Calendar
				{days}
				unit="game"
				label="{games} in the last year, on {active} {active === 1 ? 'day' : 'days'}"
				bind:pointed
			/>
		</div>
	</div>
</section>

<style>
	.scroll {
		display: flex;
		flex-direction: row-reverse;
		overflow-x: auto;
		/* In the middle of what height the accuracy beside it leaves. */
		margin-block: auto;
		/* Room for today's outline. */
		padding: 2px;
	}
	.year {
		--day-min: 5px;
		--day-gap: 2px;
		flex: 1 0 auto;
	}
	@media (max-width: 560px) {
		.year {
			--day-min: 0.5rem;
		}
	}
</style>
