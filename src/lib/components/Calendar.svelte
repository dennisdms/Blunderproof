<script lang="ts">
	/** A square for each day, the busier the brighter: a column a week, Monday first. */
	interface Props {
		/** Every day from a Monday up to today. */
		days: { day: string; count: number }[];
		/** What's counted, e.g. `move`. */
		unit: string;
		/** What it shows, for screen readers. */
		label: string;
		/** The day pointed at, as said in its tooltip. */
		pointed?: string;
	}
	let { days, unit, label, pointed = $bindable() }: Props = $props();

	const weeks = $derived(Math.ceil(days.length / 7));
	const most = $derived(Math.max(1, ...days.map((d) => d.count)));
	/** 0 for none, then four shades up to the busiest day. */
	const level = (count: number) => Math.ceil((4 * count) / most);
	const local = (day: string) => new Date(`${day}T00:00`);
	const months = $derived(
		days.flatMap(({ day }, i) => {
			const week = Math.floor(i / 7);
			// Named over the week it begins in, unless there's no room left for the name.
			return day.endsWith('-01') && week < days.length / 7 - 2
				? [{ week, name: local(day).toLocaleDateString(undefined, { month: 'short' }) }]
				: [];
		})
	);
	const title = (d: { day: string; count: number }) =>
		`${local(d.day).toLocaleDateString(undefined, { day: 'numeric', month: 'long' })}: ${
			d.count === 1 ? `1 ${unit}` : `${d.count} ${unit}s`
		}`;
</script>

<div
	class="calendar"
	role="img"
	aria-label={label}
	style:--weeks={weeks}
	onpointerleave={() => (pointed = undefined)}
>
	{#each months as m (m.week)}<span class="month" style:grid-column={m.week + 1}>
			{m.name}
		</span>{/each}
	{#each days as d, i (d.day)}
		<span
			role="presentation"
			class="day l{level(d.count)}"
			class:today={i === days.length - 1}
			style:grid-area="{(i % 7) + 2} / {Math.floor(i / 7) + 1}"
			title={title(d)}
			onpointerenter={() => (pointed = title(d))}
		></span>
	{/each}
</div>

<style>
	.calendar {
		display: grid;
		grid-template-columns: repeat(var(--weeks), minmax(var(--day-min, 0), 1fr));
		gap: var(--day-gap, 3px);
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
		border-radius: min(3px, 25%);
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
		.calendar {
			gap: 2px;
		}
	}
</style>
