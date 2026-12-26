<script lang="ts">
	import type { Color } from 'chessops/types';
	import { RESULTS } from '#lib/game-filter.js';
	import type { GameResult } from '#lib/targets.js';

	/** A game's points, White's over Black's as in `Players`, and how it went for you. */
	let { result, side }: { result: GameResult | undefined; side: Color } = $props();

	const points = (color: Color) =>
		result === 'drawn' ? '½' : (result === 'won') === (color === side) ? '1' : '0';
</script>

{#if result}
	<span class="score">
		<span class="points"><span>{points('white')}</span><span>{points('black')}</span></span>
		<span class="outcome {result}">{RESULTS[result]}</span>
	</span>
{:else}
	<span class="muted">—</span>
{/if}

<style>
	.score {
		display: inline-flex;
		align-items: center;
		gap: var(--space-2);
		vertical-align: middle;
	}
	.points {
		display: grid;
		gap: 2px;
	}
	.outcome {
		font-size: var(--text-s);
		font-weight: 600;
	}
	.outcome.won {
		color: var(--green);
	}
	.outcome.drawn {
		color: var(--fg-muted);
	}
	.outcome.lost {
		color: var(--danger);
	}
	@media (max-width: 640px) {
		.score {
			gap: var(--space-1);
		}
	}
</style>
