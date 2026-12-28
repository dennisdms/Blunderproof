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
		background: var(--eval-black);
		border: 1px solid var(--border-strong);
		border-radius: var(--radius);
		overflow: hidden;
		display: flex;
		flex-direction: column-reverse;
	}
	.eval.flipped {
		flex-direction: column;
	}
	.white {
		background: var(--eval-white);
		transition: height 0.25s ease-out;
	}
	.label {
		position: absolute;
		left: -2px;
		right: -2px;
		top: 0.3rem;
		text-align: center;
		font-size: var(--text-xs);
		font-weight: 600;
		letter-spacing: -0.03em;
		color: var(--eval-white);
		writing-mode: horizontal-tb;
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
		color: var(--eval-black);
	}
	@media (prefers-reduced-motion: reduce) {
		.white {
			transition: none;
		}
	}
</style>
