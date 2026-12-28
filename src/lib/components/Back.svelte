<script lang="ts">
	/** On a phone, where deck pages hide the app's header, the way back out. */
	let { href, label }: { href: string; label: string } = $props();
</script>

<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- callers pass a resolved href -->
<a class="back" {href} aria-label={label} title={label}>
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
			margin: 0 calc(-1 * var(--space-1)) 0 calc(-1 * var(--space-2));
			color: var(--fg-muted);
		}
		.back:hover {
			color: var(--fg);
		}
	}
	svg {
		width: 1.25rem;
		height: 1.25rem;
		fill: none;
		stroke: currentColor;
		stroke-width: 2;
		stroke-linecap: round;
		stroke-linejoin: round;
	}
</style>
