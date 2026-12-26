<script lang="ts">
	import { formatDay } from './format-day';
	import LineChart from './LineChart.svelte';

	/** A rating over time, by the day, oldest first. */
	let { days }: { days: { at: Date; rating: number }[] } = $props();

	const from = $derived(days[0].at.getTime());
	const span = $derived(days[days.length - 1].at.getTime() - from);
	/** Lines at round numbers around the ratings, at most five of them. */
	const scale = $derived.by(() => {
		const ratings = days.map((d) => d.rating);
		const [low, high] = [Math.min(...ratings), Math.max(...ratings)];
		for (const step of [25, 50, 100, 200, 250, 500, 1000]) {
			const floor = Math.floor(low / step) * step;
			const top = Math.max(Math.ceil(high / step) * step, floor + step);
			const steps = (top - floor) / step;
			if (steps <= 4) return Array.from({ length: steps + 1 }, (_, i) => top - i * step);
		}
		return [high, low];
	});
</script>

<LineChart
	points={days.map((d) => ({
		x: (d.at.getTime() - from) / span,
		value: d.rating,
		title: String(d.rating),
		detail: formatDay(d.at)
	}))}
	{scale}
	label="Rating from {days[0].rating} on {formatDay(days[0].at)} to {days[days.length - 1]
		.rating} on {formatDay(days[days.length - 1].at)}"
/>
