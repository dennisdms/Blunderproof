<script lang="ts">
	/**
	 * On a phone, where a page of its own hides the app's bar, the way back out: an arrow in the row
	 * the page starts with, never one of its own. It's a glass circle on every page. `label` is where
	 * to, for screen readers.
	 */
	let { href, label }: { href: string; label: string } = $props();
</script>

<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- callers pass a resolved href -->
<a class="back glass" {href} aria-label={label}>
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
