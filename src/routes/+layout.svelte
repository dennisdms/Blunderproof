<script lang="ts">
	import favicon from '#lib/assets/favicon.svg';
	import { resolve } from '$app/paths';
	import '../app.css';
	import type { LayoutProps } from './$types';

	let { children }: LayoutProps = $props();
</script>

<svelte:head>
	<link rel="icon" href={favicon} />
	<title>Blunderproof</title>
</svelte:head>

<header>
	<a class="brand" href={resolve('/')}>Blunderproof</a>
	<nav><a href={resolve('/decks')}>Decks</a></nav>
</header>

<main>
	{@render children()}
</main>

<style>
	header {
		display: flex;
		align-items: center;
		gap: 1.5rem;
		padding: 0.75rem 1rem;
		border-bottom: 1px solid var(--line);
	}
	.brand {
		font-weight: 700;
		color: inherit;
		text-decoration: none;
	}
	main {
		max-width: 1100px;
		margin: 0 auto;
		padding: 1.5rem 1rem;
	}
</style>
