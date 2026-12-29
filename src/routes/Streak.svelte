<script lang="ts">
	import Calendar from '#lib/components/Calendar.svelte';
	import type { streak as load } from '#lib/server/home.js';

	/** Days practiced in a row, beside a calendar of the last weeks: a column a week, Monday first. */
	let { streak }: { streak: ReturnType<typeof load> } = $props();

	const practiced = $derived(streak.calendar.filter((d) => d.count > 0).length);
</script>

<div class="streak">
	<p>
		<strong>{streak.days}</strong>
		{streak.days === 1 ? 'day' : 'days'} in a row
		{#if !streak.today}
			<span class="muted">
				{streak.days > 0 ? 'Practice today to keep it' : 'Practice today to start'}
			</span>
		{/if}
	</p>
	<div class="calendar">
		<Calendar
			days={streak.calendar}
			unit="move"
			label="Practiced on {practiced} of the last {streak.calendar.length} days"
		/>
	</div>
</div>

<style>
	.streak {
		display: flex;
		align-items: center;
		gap: var(--space-6);
	}
	p {
		flex: none;
		width: 7rem;
		margin: 0;
		font-size: var(--text-s);
		line-height: 1.4;
	}
	strong {
		display: block;
		font-size: 2.75rem;
		font-weight: 700;
		line-height: 1.1;
		letter-spacing: -0.03em;
	}
	p .muted {
		display: block;
	}
	.calendar {
		flex: 1;
		min-width: 0;
		max-width: 44rem;
	}
	@media (max-width: 560px) {
		.streak {
			flex-direction: column;
			align-items: stretch;
			gap: var(--space-4);
		}
		p {
			width: auto;
		}
	}
</style>
