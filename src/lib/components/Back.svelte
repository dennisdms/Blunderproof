<script lang="ts">
	/** On a phone, where a page of its own hides the app's bar, the way back out: `label` is where to. */
	let { href, label }: { href: string; label: string } = $props();
</script>

<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- callers pass a resolved href -->
<a class="back glass" {href}>
	<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7" /></svg>
	<span>{label}</span>
</a>

<style>
	.back {
		display: none;
	}
	@media (max-width: 760px) {
		.back {
			display: flex;
			align-items: center;
			gap: var(--space-1);
			flex: none;
			align-self: center;
			max-width: 11rem;
			height: var(--tap);
			margin-left: calc(-1 * var(--space-1));
			padding: 0 var(--space-4) 0 var(--space-2);
			border-radius: 999px;
			color: var(--fg);
			font-size: var(--text-m);
			font-weight: 600;
		}
		.back:hover {
			text-decoration: none;
		}
	}
	span {
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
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
