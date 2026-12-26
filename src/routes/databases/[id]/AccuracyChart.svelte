<script lang="ts">
	import { accuracyPoints } from '#lib/accuracy.js';
	import { formatDay } from './format-day';
	import LineChart from './LineChart.svelte';

	/** A player's accuracy over time, oldest first, each point a game or an average of some. */
	interface Props {
		games: Parameters<typeof accuracyPoints>[0];
		href: (id: string) => string;
	}
	let { games, href }: Props = $props();
	const points = $derived(accuracyPoints(games));

	const lowest = $derived(Math.min(50, ...points.map((p) => p.accuracy)));
	/** The scale starts at a round number under the worst game. */
	const floor = $derived(Math.max(0, Math.floor((lowest - 5) / 25) * 25));
	const percent = (n: number) => `${n}%`;
	/** When a point's games were played, e.g. "Dec 3 – Dec 9". */
	const when = (p: (typeof points)[number]) =>
		[...new Set([p.from, p.to].flatMap((at) => (at ? [formatDay(at)] : [])))].join(' – ');
</script>

<LineChart
	points={points.map((p, i) => ({
		x: i / (points.length - 1),
		value: p.accuracy,
		title: `${p.accuracy.toFixed(1)}%`,
		detail: [p.label, when(p)].filter(Boolean).join(', '),
		href: p.id && href(p.id)
	}))}
	scale={[100, 75, 50, 25, 0].filter((n) => n >= floor)}
	format={percent}
	label="Accuracy over {games.length} analysed games, from {Math.round(
		points[0].accuracy
	)}% to {Math.round(points[points.length - 1].accuracy)}%"
/>
