<script lang="ts">
	import { formatClock } from '#lib/games.js';

	/** A side's clock, big like on a chess site; the one running lit like the white of the eval bar. */
	let {
		side,
		seconds,
		running
	}: { side: 'white' | 'black'; seconds: number | undefined; running: boolean } = $props();
</script>

<span
	class="clock {side}"
	class:running
	title={side === 'white' ? 'White’s clock' : 'Black’s clock'}
>
	{formatClock(seconds)}
</span>

<style>
	.clock {
		padding: 0 var(--space-3);
		border-radius: var(--radius);
		line-height: 1.875rem;
		background: var(--bg-raised);
		font-size: var(--text-l);
		font-weight: 700;
		font-variant-numeric: tabular-nums;
		white-space: nowrap;
		color: var(--fg-muted);
	}
	.clock.running {
		background: var(--eval-white);
		color: var(--eval-black);
	}
</style>
