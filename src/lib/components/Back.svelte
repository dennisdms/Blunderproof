<script lang="ts">
	import { placeName } from '#lib/place.js';
	import { backOnClick, previous } from '#lib/trail.svelte.js';

	/**
	 * The way back out of a page of its own: an arrow in the row the page starts with, never one of
	 * its own. It goes back as the browser does, to the last page as you left it. When this page was
	 * the first one opened it leads to `href`, the page it belongs under, which is called `label`.
	 */
	let { href, label }: { href: string; label: string } = $props();

	const last = $derived(previous());
	const name = $derived(
		!last || last.pathname === href.split('?')[0] ? label : placeName(last.pathname)
	);
</script>

<!-- eslint-disable svelte/no-navigation-without-resolve -- callers pass a resolved href -->
<a
	class="back glass"
	href={last ? last.pathname + last.search : href}
	aria-label="Back to {name}"
	title="Back to {name}"
	onclickcapture={backOnClick}
>
	<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7" /></svg>
</a>

<!-- eslint-enable svelte/no-navigation-without-resolve -->

<style>
	.back {
		display: grid;
		place-items: center;
		flex: none;
		align-self: center;
		width: 2.25rem;
		height: 2.25rem;
		border-radius: 999px;
		color: var(--fg);
	}
	.back:hover {
		background: var(--bg-hover);
	}
	svg {
		flex: none;
		width: 1.25rem;
		height: 1.25rem;
		fill: none;
		stroke: currentColor;
		stroke-width: 2;
		stroke-linecap: round;
		stroke-linejoin: round;
	}
	@media (max-width: 760px) {
		.back {
			width: var(--tap);
			height: var(--tap);
		}
		svg {
			width: 1.5rem;
			height: 1.5rem;
		}
	}
</style>
