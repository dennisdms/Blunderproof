<script lang="ts">
	import type { TimeClass } from '#lib/targets.js';

	/** How fast a game was: a bullet, a lightning bolt, a stopwatch, or a sun for days per move. */
	let { speed }: { speed: TimeClass | undefined } = $props();

	const LABELS = { bullet: 'Bullet', blitz: 'Blitz', rapid: 'Rapid', daily: 'Daily' };
	const label = $derived(speed ? LABELS[speed] : 'Unknown time control');
</script>

<svg class={speed} viewBox="0 0 24 24" role="img" aria-label={label}>
	<title>{label}</title>
	{#if speed === 'bullet'}
		<g transform="rotate(45 12 12)">
			<path d="M8 20.5V9.5C8 6 10 3 12 1.5c2 1.5 4 4.5 4 8v11zM8 16.5h8" />
		</g>
	{:else if speed === 'blitz'}
		<path d="M13.5 2.5 5 13.5h6l-1.5 8 9-11.5h-6z" />
	{:else if speed === 'rapid'}
		<circle cx="12" cy="13.5" r="8" />
		<path d="M12 13.5v-4M9.5 2.5h5M12 2.5v3" />
	{:else if speed === 'daily'}
		<circle cx="12" cy="12" r="4.5" />
		<path
			d="M12 2v2.5M12 19.5V22M2 12h2.5M19.5 12H22M4.9 4.9l1.8 1.8M17.3 17.3l1.8 1.8M4.9 19.1l1.8-1.8M17.3 6.7l1.8-1.8"
		/>
	{:else}
		<circle cx="12" cy="12" r="8" />
		<path d="M9 12h6" />
	{/if}
</svg>

<style>
	svg {
		display: block;
		width: 1.5rem;
		height: 1.5rem;
		margin: 0 auto;
		fill: none;
		stroke: var(--fg-muted);
		stroke-width: 2;
		stroke-linecap: round;
		stroke-linejoin: round;
	}
	.bullet {
		stroke: var(--accent);
	}
	.blitz,
	.daily {
		stroke: var(--yellow);
	}
	.rapid {
		stroke: var(--green);
	}
</style>
