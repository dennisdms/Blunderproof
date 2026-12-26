<script lang="ts">
	import type { streak as load } from '#lib/server/home.js';

	/** Days practiced in a row, beside a calendar of the last weeks: a column a week, Monday first. */
	let { streak }: { streak: ReturnType<typeof load> } = $props();

	const most = $derived(Math.max(1, ...streak.calendar.map((d) => d.moves)));
	/** 0 for none, then four shades up to the busiest day. */
	const level = (moves: number) => Math.ceil((4 * moves) / most);
	const local = (day: string) => new Date(`${day}T00:00`);
	const months = $derived(
		streak.calendar.flatMap(({ day }, i) => {
			const week = Math.floor(i / 7);
			// Named over the week it begins in, unless there's no room left for the name.
			return day.endsWith('-01') && week < streak.calendar.length / 7 - 2
				? [{ week, name: local(day).toLocaleDateString(undefined, { month: 'short' }) }]
				: [];
		})
	);
	const practiced = $derived(streak.calendar.filter((d) => d.moves > 0).length);
	const title = (d: { day: string; moves: number }) =>
		`${local(d.day).toLocaleDateString(undefined, { day: 'numeric', month: 'long' })}: ${
			d.moves === 1 ? '1 move' : `${d.moves} moves`
		}`;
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
	<div
		class="calendar"
		role="img"
		aria-label="Practiced on {practiced} of the last {streak.calendar.length} days"
		style:--weeks={Math.ceil(streak.calendar.length / 7)}
	>
		{#each months as m (m.week)}<span class="month" style:grid-column={m.week + 1}>
				{m.name}
			</span>{/each}
		{#each streak.calendar as d, i (d.day)}
			<span
				class="day l{level(d.moves)}"
				class:today={i === streak.calendar.length - 1}
				style:grid-area="{(i % 7) + 2} / {Math.floor(i / 7) + 1}"
				title={title(d)}
			></span>
		{/each}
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
		max-width: 34rem;
		display: grid;
		grid-template-columns: repeat(var(--weeks), minmax(0, 1fr));
		gap: 3px;
	}
	.month {
		grid-row: 1;
		width: 0;
		white-space: nowrap;
		font-size: var(--text-xs);
		color: var(--fg-muted);
	}
	.day {
		aspect-ratio: 1;
		border-radius: 3px;
		background: var(--bg-raised);
	}
	.l1 {
		background: color-mix(in srgb, var(--accent) 35%, var(--bg-panel));
	}
	.l2 {
		background: color-mix(in srgb, var(--accent) 55%, var(--bg-panel));
	}
	.l3 {
		background: color-mix(in srgb, var(--accent) 78%, var(--bg-panel));
	}
	.l4 {
		background: var(--accent);
	}
	.today {
		outline: 1.5px solid var(--fg);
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
		.calendar {
			gap: 2px;
		}
	}
</style>
