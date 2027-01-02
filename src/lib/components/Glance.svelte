<script lang="ts">
	import type { Color } from 'chessops/types';
	import MiniBoard from './MiniBoard.svelte';

	/** A small board floating by the move under the pointer, with the position it leads to. */
	interface Props {
		fen: string;
		lastMove?: string;
		orientation?: Color;
		/** The move to float by. */
		by: HTMLElement;
	}
	let { fen, lastMove, orientation, by }: Props = $props();

	const GAP = 8;

	// In the top layer, so the panel it's in doesn't cut it off; it ends where what it's in does.
	function float(el: HTMLElement) {
		el.showPopover();
		const move = by.getBoundingClientRect();
		const { width, height } = el.getBoundingClientRect();
		const below = move.bottom + GAP;
		const top = below + height + GAP > innerHeight ? move.top - GAP - height : below;
		const end = el.parentElement!.getBoundingClientRect().right;
		const left = Math.min(move.left, end - width);
		el.style.top = `${Math.max(GAP, top)}px`;
		el.style.left = `${Math.max(GAP, left)}px`;
	}
</script>

<div class="glance" popover="manual" {@attach float}>
	<MiniBoard {fen} {lastMove} {orientation} />
</div>

<style>
	.glance {
		position: fixed;
		inset: auto;
		width: 14rem;
		margin: 0;
		padding: 0;
		border: 1px solid var(--border-strong);
		border-radius: var(--radius);
		background: none;
		box-shadow: 0 8px 32px rgb(0 0 0 / 0.5);
		pointer-events: none;
	}
</style>
