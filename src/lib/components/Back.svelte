<script lang="ts">
	/**
	 * On a phone, where a page of its own hides the app's bar, the way back out: an arrow in the row
	 * the page starts with, never one of its own. `label` is where to, for screen readers. One that
	 * floats over the page as it scrolls is on glass.
	 */
	let {
		href,
		label,
		floating = false
	}: { href: string; label: string; floating?: boolean } = $props();
</script>

<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- callers pass a resolved href -->
<a class="back" class:glass={floating} {href} aria-label={label}>
	<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7" /></svg>
</a>

<style>
	.back {
		display: none;
	}
	@media (max-width: 760px) {
		.back {
			display: grid;
			place-items: center;
			flex: none;
			align-self: center;
			width: var(--tap);
			height: var(--tap);
			border-radius: 999px;
			color: var(--fg);
		}
		/* The arrow itself, not the space to tap around it, lines up with the page's edge. */
		.back:not(.glass) {
			margin: 0 calc(-1 * var(--space-2)) 0 calc(-1 * var(--space-4));
		}
	}
	svg {
		flex: none;
		width: 1.5rem;
		height: 1.5rem;
		fill: none;
		stroke: currentColor;
		stroke-width: 2;
		stroke-linecap: round;
		stroke-linejoin: round;
	}
</style>
