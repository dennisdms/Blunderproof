<script lang="ts">
	import '@fontsource-variable/ibm-plex-sans/wght.css';
	import '@fontsource-variable/ibm-plex-sans/wght-italic.css';
	import '@fontsource-variable/jetbrains-mono/wght.css';
	import '@fontsource/noto-sans-symbols-2/symbols-400.css';
	import favicon from '#lib/assets/favicon.svg';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import '../app.css';
	import type { LayoutProps } from './$types';

	let { children, data }: LayoutProps = $props();

	// A deck's own pages give a phone's whole screen to the board, with a back button of their own.
	const immersive = $derived(/^\/decks\/(?!new$)[^/]+/.test(page.url.pathname));
</script>

<svelte:head>
	<link rel="icon" href={favicon} />
	<title>Blunderproof</title>
</svelte:head>

<!-- An editor's shell: an activity bar of icons on the left, the page beside it. -->
<div class="shell" class:immersive>
	<header>
		<a class="logo" href={resolve('/')} title="Blunderproof">
			<img src={favicon} alt="Blunderproof" width="28" height="28" />
		</a>
		<nav aria-label="Main">
			<a
				href={resolve('/decks')}
				title="Decks"
				aria-current={page.url.pathname.startsWith('/decks') ? 'page' : undefined}
			>
				<svg viewBox="0 0 24 24" aria-hidden="true">
					<rect x="4" y="7" width="12" height="14" rx="1.5" />
					<path d="M8 3.5h10.5A1.5 1.5 0 0 1 20 5v13" />
				</svg>
				<span class="label">Decks</span>
			</a>
			<a
				href={resolve('/inbox')}
				title="Inbox"
				aria-current={/^\/(inbox|review)/.test(page.url.pathname) ? 'page' : undefined}
			>
				<svg viewBox="0 0 24 24" aria-hidden="true">
					<path d="M3.5 13.5 6 5.5A1.5 1.5 0 0 1 7.4 4.5h9.2A1.5 1.5 0 0 1 18 5.5l2.5 8" />
					<path
						d="M3.5 13.5V18A1.5 1.5 0 0 0 5 19.5h14a1.5 1.5 0 0 0 1.5-1.5v-4.5h-5a3.5 3.5 0 0 1-7 0z"
					/>
				</svg>
				<span class="label">Inbox</span>
				{#if data.inbox > 0}<span class="count" aria-label="{data.inbox} waiting">
						{data.inbox}
					</span>{/if}
			</a>
			<a
				href={resolve('/databases')}
				title="Databases"
				aria-current={page.url.pathname.startsWith('/databases') ? 'page' : undefined}
			>
				<svg viewBox="0 0 24 24" aria-hidden="true">
					<ellipse cx="12" cy="5.5" rx="7.5" ry="2.75" />
					<path d="M4.5 5.5v13c0 1.5 3.4 2.75 7.5 2.75s7.5-1.25 7.5-2.75v-13" />
					<path d="M4.5 12c0 1.5 3.4 2.75 7.5 2.75s7.5-1.25 7.5-2.75" />
				</svg>
				<span class="label">Databases</span>
				{#if data.queued > 0}<span class="count" aria-label="{data.queued} analysing or waiting">
						{data.queued}
					</span>{/if}
			</a>
		</nav>
		<nav class="end" aria-label="Settings">
			<a
				href={resolve('/settings')}
				title="Settings"
				aria-current={page.url.pathname.startsWith('/settings') ? 'page' : undefined}
			>
				<svg viewBox="0 0 24 24" aria-hidden="true">
					<circle cx="12" cy="12" r="3" />
					<path
						d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M5.3 18.7l2.1-2.1M16.6 7.4l2.1-2.1"
					/>
				</svg>
				<span class="label">Settings</span>
			</a>
		</nav>
	</header>

	<main>
		{@render children()}
	</main>
</div>

<style>
	.shell {
		display: grid;
		grid-template-columns: 3.5rem minmax(0, 1fr);
		min-height: 100svh;
	}
	header {
		position: sticky;
		top: 0;
		height: 100svh;
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: var(--space-4);
		padding: var(--space-3) 0;
		background: var(--bg-deep);
		border-right: 1px solid var(--border);
	}
	.logo {
		display: grid;
		place-items: center;
		width: 2.5rem;
		height: 2.5rem;
	}
	.logo img {
		display: block;
		border-radius: var(--radius);
	}
	nav {
		display: flex;
		flex-direction: column;
		align-self: stretch;
	}
	nav.end {
		margin-top: auto;
	}
	nav a {
		position: relative;
		display: grid;
		justify-items: center;
		gap: 2px;
		padding: var(--space-2) 0;
		color: var(--fg-faint);
		text-decoration: none;
	}
	nav a:hover {
		color: var(--fg);
		text-decoration: none;
	}
	nav a[aria-current='page'] {
		color: var(--fg);
	}
	nav a[aria-current='page']::before {
		content: '';
		position: absolute;
		left: 0;
		top: var(--space-1);
		bottom: var(--space-1);
		width: 2px;
		background: var(--accent);
	}
	nav svg {
		width: 1.375rem;
		height: 1.375rem;
		fill: none;
		stroke: currentColor;
		stroke-width: 1.6;
		stroke-linecap: round;
		stroke-linejoin: round;
	}
	.count {
		position: absolute;
		top: 2px;
		right: 8px;
		min-width: 1.1rem;
		padding: 0 3px;
		border-radius: 0.55rem;
		background: var(--accent);
		color: var(--on-accent);
		font-family: var(--mono);
		font-size: 0.625rem;
		font-weight: 700;
		line-height: 1.1rem;
		text-align: center;
	}
	.label {
		font-family: var(--mono);
		font-size: 0.5625rem;
		letter-spacing: 0.02em;
	}
	main {
		min-width: 0;
		padding: var(--space-6) var(--space-6) var(--space-12);
	}
	/* A board page fits the window: it sizes itself to end just above the bottom edge. */
	@media (min-width: 761px) {
		main:has(:global(.study)) {
			padding-bottom: 0;
		}
	}
	@media (max-width: 560px) {
		.shell {
			grid-template-columns: minmax(0, 1fr);
			grid-template-rows: auto 1fr;
		}
		header {
			position: static;
			height: auto;
			flex-direction: row;
			padding: 0 var(--space-3);
			border-right: none;
			border-bottom: 1px solid var(--border);
		}
		nav {
			flex-direction: row;
			gap: var(--space-2);
		}
		nav.end {
			margin: 0 0 0 auto;
		}
		nav a {
			padding: var(--space-2) var(--space-3);
		}
		nav a[aria-current='page']::before {
			top: auto;
			left: var(--space-1);
			right: var(--space-1);
			bottom: 0;
			width: auto;
			height: 2px;
		}
		main {
			padding: var(--space-4) var(--space-4) var(--space-12);
		}
	}
	@media (max-width: 760px) {
		.immersive {
			grid-template-columns: minmax(0, 1fr);
			grid-template-rows: 1fr;
		}
		.immersive header {
			display: none;
		}
		.immersive main {
			padding: 0 0 var(--space-6);
		}
	}
</style>
