<script lang="ts">
	import '@fontsource-variable/literata/opsz.css';
	import '@fontsource-variable/literata/opsz-italic.css';
	import '@fontsource/noto-sans-symbols-2/symbols-400.css';
	import favicon from '#lib/assets/favicon.svg';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import '../app.css';
	import type { LayoutProps } from './$types';

	let { children }: LayoutProps = $props();
</script>

<svelte:head>
	<link rel="icon" href={favicon} />
	<title>Blunderproof</title>
</svelte:head>

<header>
	<a class="wordmark" href={resolve('/')}>Blunderproof</a>
	<nav aria-label="Main">
		<a
			href={resolve('/decks')}
			aria-current={page.url.pathname.startsWith('/decks') ? 'page' : undefined}
		>
			Decks
		</a>
		<a
			href={resolve('/engines')}
			aria-current={page.url.pathname.startsWith('/engines') ? 'page' : undefined}
		>
			Engines
		</a>
	</nav>
</header>

<main>
	{@render children()}
</main>

<style>
	header {
		display: flex;
		align-items: baseline;
		gap: var(--space-8);
		max-width: 72rem;
		margin: 0 auto;
		padding: var(--space-4) var(--space-4) var(--space-3);
		border-bottom: 1px solid var(--rule);
	}
	.wordmark {
		font-size: var(--text-l);
		font-weight: 700;
		font-style: italic;
		letter-spacing: -0.01em;
		color: var(--ink);
		text-decoration: none;
	}
	nav {
		display: flex;
		gap: var(--space-6);
	}
	nav a {
		color: var(--pencil);
		text-decoration: none;
	}
	nav a:hover,
	nav a[aria-current='page'] {
		color: var(--ink);
		text-decoration: underline;
		text-decoration-color: var(--binding);
		text-decoration-thickness: 2px;
	}
	main {
		max-width: 72rem;
		margin: 0 auto;
		padding: var(--space-6) var(--space-4) var(--space-12);
	}
</style>
