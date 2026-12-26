<script lang="ts">
	import type { Snippet } from 'svelte';

	/** What a page shows with nothing on it: its icon from the sidebar, large and faint, over a few words. */
	let { icon, title, children }: { icon: 'inbox' | 'reviews'; title: string; children?: Snippet } =
		$props();
</script>

<div class="empty">
	<svg viewBox="0 0 24 24" aria-hidden="true">
		{#if icon === 'inbox'}
			<path d="M3.5 13.5 6 5.5A1.5 1.5 0 0 1 7.4 4.5h9.2A1.5 1.5 0 0 1 18 5.5l2.5 8" />
			<path
				d="M3.5 13.5V18A1.5 1.5 0 0 0 5 19.5h14a1.5 1.5 0 0 0 1.5-1.5v-4.5h-5a3.5 3.5 0 0 1-7 0z"
			/>
		{:else}
			<path
				d="M12 6.5C10 5 7.5 4.5 4 4.5v13.5c3.5 0 6 .5 8 2 2-1.5 4.5-2 8-2V4.5c-3.5 0-6 .5-8 2z"
			/>
			<path d="M12 6.5V20" />
		{/if}
	</svg>
	<p class="title">{title}</p>
	{#if children}<p class="hint">{@render children()}</p>{/if}
</div>

<style>
	.empty {
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		min-height: 60svh;
		text-align: center;
	}
	svg {
		width: 8rem;
		height: 8rem;
		margin-bottom: var(--space-4);
		fill: none;
		stroke: var(--fg-muted);
		stroke-width: 1;
		stroke-linecap: round;
		stroke-linejoin: round;
		opacity: 0.35;
	}
	p {
		margin: 0;
		color: var(--fg-muted);
	}
	.title {
		font-size: var(--text-l);
		font-weight: 600;
	}
	.hint {
		max-width: 24rem;
		margin-top: var(--space-2);
		font-size: var(--text-s);
		text-wrap: balance;
	}
</style>
