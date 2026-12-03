<script lang="ts">
	import type { Color } from 'chessops/types';

	interface Props {
		/** White's winning chances, 0–100; undefined while there's no evaluation yet. */
		win?: number;
		/** The evaluation as text, shown at the end of the side that's better. */
		label?: string;
		/** The side at the bottom of the board. */
		orientation: Color;
	}

	let { win, label, orientation }: Props = $props();

	const white = $derived(win ?? 50);
	const whiteBetter = $derived(white >= 50);
</script>

<!-- White's share fills from White's end of the board, like the board it sits beside. -->
<div
	class="eval"
	class:flipped={orientation === 'black'}
	role="meter"
	aria-label="Evaluation"
	aria-valuemin={0}
	aria-valuemax={100}
	aria-valuenow={Math.round(white)}
	aria-valuetext={label ?? 'No evaluation yet'}
>
	<div class="white" style:height="{white}%"></div>
	{#if label}
		<span class="label" class:on-white={whiteBetter} class:at-white={whiteBetter}>{label}</span>
	{/if}
</div>

<style>
	.eval {
		position: relative;
		height: 100%;
		background: #3b332c;
		border-radius: var(--radius);
		overflow: hidden;
		display: flex;
		flex-direction: column-reverse;
	}
	.eval.flipped {
		flex-direction: column;
	}
	.white {
		background: #f6f1e8;
		transition: height 0.4s ease;
	}
	.label {
		position: absolute;
		left: 0;
		right: 0;
		top: 0.3rem;
		text-align: center;
		font-size: 0.6875rem;
		font-weight: 650;
		font-variant-numeric: tabular-nums;
		color: #f6f1e8;
		writing-mode: horizontal-tb;
		letter-spacing: -0.02em;
	}
	.label.at-white {
		top: auto;
		bottom: 0.3rem;
	}
	.flipped .label {
		top: auto;
		bottom: 0.3rem;
	}
	.flipped .label.at-white {
		top: 0.3rem;
		bottom: auto;
	}
	.label.on-white {
		color: #3b332c;
	}
	@media (prefers-reduced-motion: reduce) {
		.white {
			transition: none;
		}
	}
</style>
