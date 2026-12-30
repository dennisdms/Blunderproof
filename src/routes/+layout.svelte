<script lang="ts">
	import '@fontsource/noto-sans-symbols-2/symbols-400.css';
	import favicon from '#lib/assets/favicon.svg';
	import Jobs from '#lib/components/Jobs.svelte';
	import SourceIcon from '#lib/components/SourceIcon.svelte';
	import { remember } from '#lib/place.js';
	import { SIDEBAR_COOKIE } from '#lib/sidebar.js';
	import { afterNavigate } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import '../app.css';
	import type { LayoutProps } from './$types';

	let { children, data }: LayoutProps = $props();

	// One deck, review, game, database or tool has a phone's whole screen, without the bar of tabs:
	// those pages have a back button of their own.
	const immersive = $derived(/^\/(decks|review|databases|tools)\/[^/]+/.test(page.url.pathname));

	// svelte-ignore state_referenced_locally
	let collapsed = $state(data.collapsed);
	function toggle() {
		collapsed = !collapsed;
		document.cookie = `${SIDEBAR_COOKIE}=${collapsed ? 'collapsed' : 'open'}; path=/; max-age=31536000; samesite=lax`;
	}

	// svelte-ignore state_referenced_locally
	let jobs = $state(data.jobs);

	/** A phone's sheet with what its bar of tabs has no room for. */
	let more: HTMLElement;
	let moreOpen = $state(false);
	afterNavigate(() => {
		more.hidePopover();
		remember(page.url);
	});

	const at = (pattern: RegExp) => (pattern.test(page.url.pathname) ? 'page' : undefined);
	/** Where an open review belongs: with the finished ones, or still in the Inbox. */
	const finished = $derived(
		(page.data as { review?: { status: string } }).review?.status === 'reviewed'
	);
</script>

<svelte:head>
	<link rel="icon" href={favicon} />
	<title>Blunderproof</title>
</svelte:head>

<div class="shell" class:immersive class:collapsed>
	<header class="glass">
		<div class="brand">
			<a class="logo" href={resolve('/')} title="Blunderproof">
				<img src={favicon} alt="" width="24" height="24" />
				<span class="text">Blunderproof</span>
			</a>
			<button
				class="toggle"
				onclick={toggle}
				aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
				title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
			>
				<svg viewBox="0 0 24 24" aria-hidden="true">
					<rect x="4" y="5" width="16" height="14" rx="2" />
					<path d="M9.5 5v14" />
				</svg>
			</button>
		</div>
		<nav aria-label="Main">
			<div class="group">
				<a href={resolve('/')} title="Home" aria-current={at(/^\/$/)}>
					<svg viewBox="0 0 24 24" aria-hidden="true">
						<path d="M4 11 12 4l8 7v8a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 19z" />
						<path d="M9.5 20.5V14h5v6.5" />
					</svg>
					<span class="text">Home</span>
				</a>
				<a
					href={resolve('/inbox')}
					title="Inbox"
					aria-current={at(finished ? /^\/inbox/ : /^\/(inbox|review\/)/)}
				>
					<svg viewBox="0 0 24 24" aria-hidden="true">
						<path d="M3.5 13.5 6 5.5A1.5 1.5 0 0 1 7.4 4.5h9.2A1.5 1.5 0 0 1 18 5.5l2.5 8" />
						<path
							d="M3.5 13.5V18A1.5 1.5 0 0 0 5 19.5h14a1.5 1.5 0 0 0 1.5-1.5v-4.5h-5a3.5 3.5 0 0 1-7 0z"
						/>
					</svg>
					<span class="text">Inbox</span>
					{#if data.inbox > 0}<span class="count due" aria-label="{data.inbox} waiting">
							{data.inbox}
						</span>{/if}
				</a>
				<a
					href={resolve('/reviews')}
					title="Reviews"
					aria-current={at(finished ? /^\/review(s$|\/)/ : /^\/reviews$/)}
				>
					<svg viewBox="0 0 24 24" aria-hidden="true">
						<path
							d="M12 6.5C10 5 7.5 4.5 4 4.5v13.5c3.5 0 6 .5 8 2 2-1.5 4.5-2 8-2V4.5c-3.5 0-6 .5-8 2z"
						/>
						<path d="M12 6.5V20" />
					</svg>
					<span class="text">Reviews</span>
				</a>
				<a
					href={resolve('/decks/(library)/[[id]]', {})}
					title="Decks"
					aria-current={at(/^\/decks/)}
				>
					<svg viewBox="0 0 24 24" aria-hidden="true">
						<rect x="4" y="7" width="12" height="14" rx="1.5" />
						<path d="M8 3.5h10.5A1.5 1.5 0 0 1 20 5v13" />
					</svg>
					<span class="text">Decks</span>
				</a>
				<a class="wide" href={resolve('/tools')} title="Tools" aria-current={at(/^\/tools/)}>
					<svg viewBox="0 0 24 24" aria-hidden="true">
						<path
							d="M14.5 6.5a4 4 0 0 1 5-1.2l-2.7 2.7 1.7 1.7 2.7-2.7a4 4 0 0 1-5.4 4.9l-7.6 7.6a1.8 1.8 0 0 1-2.6-2.6l7.6-7.6a4 4 0 0 1 1.3-2.8z"
						/>
					</svg>
					<span class="text">Tools</span>
				</a>
			</div>
			<div class="group databases">
				<div class="heading">
					<a
						href={resolve('/databases')}
						title="Databases"
						aria-current={at(/^\/databases(\/new)?$/)}
						class:within={at(/^\/databases/)}
					>
						<svg viewBox="0 0 24 24" aria-hidden="true">
							<ellipse cx="12" cy="5.5" rx="7.5" ry="2.75" />
							<path d="M4.5 5.5v13c0 1.5 3.4 2.75 7.5 2.75s7.5-1.25 7.5-2.75v-13" />
							<path d="M4.5 12c0 1.5 3.4 2.75 7.5 2.75s7.5-1.25 7.5-2.75" />
						</svg>
						<span class="text">Databases</span>
					</a>
					<a
						class="add"
						href={resolve('/databases/new')}
						aria-label="Add database"
						title="Add database"
					>
						<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>
					</a>
				</div>
				{#each data.databases as d (d.id)}
					<a
						class="entry"
						href={resolve('/databases/[id]', { id: d.id })}
						title={d.name}
						aria-current={page.params.id === d.id ? 'page' : undefined}
					>
						<SourceIcon source={d.source} size="1.0625rem" />
						<span class="text">{d.name}</span>
						<span class="count" aria-label="{d.games} games">{d.games.toLocaleString('en')}</span>
					</a>
				{/each}
			</div>
			<div class="group end">
				<a href={resolve('/settings')} title="Settings" aria-current={at(/^\/settings/)}>
					<svg viewBox="0 0 24 24" aria-hidden="true">
						<path d="M4 7h9M17 7h3M4 17h3M11 17h9M15 4.5v5M9 14.5v5" />
					</svg>
					<span class="text">Settings</span>
				</a>
				<button
					popovertarget="jobs"
					title="Jobs"
					aria-label={jobs > 0 ? `Jobs, ${jobs} running or waiting` : 'Jobs'}
				>
					<svg viewBox="0 0 24 24" aria-hidden="true">
						<path d="M3 12h4l3-7 4 14 3-7h4" />
					</svg>
					<span class="text">Jobs</span>
					{#if jobs > 0}<span class="count due">{jobs}</span>{/if}
				</button>
			</div>
			<button
				class="more"
				popovertarget="more"
				aria-label={jobs > 0 ? `More, ${jobs} jobs running or waiting` : 'More'}
				aria-current={at(/^\/(tools|databases|settings)/)}
				aria-expanded={moreOpen}
			>
				<svg viewBox="0 0 24 24" aria-hidden="true">
					<path d="M5.5 12h.01M12 12h.01M18.5 12h.01" stroke-width="3" />
				</svg>
				<span class="text">More</span>
				{#if jobs > 0}<span class="count due">{jobs}</span>{/if}
			</button>
		</nav>
	</header>

	<!-- Beside the bar rather than in it: glass doesn't go in glass. -->
	<div
		class="sheet glass"
		id="more"
		popover
		bind:this={more}
		ontoggle={(e) => (moreOpen = e.newState === 'open')}
	>
		<nav aria-label="More">
			<a href={resolve('/tools')} aria-current={at(/^\/tools/)}>
				<svg viewBox="0 0 24 24" aria-hidden="true">
					<path
						d="M14.5 6.5a4 4 0 0 1 5-1.2l-2.7 2.7 1.7 1.7 2.7-2.7a4 4 0 0 1-5.4 4.9l-7.6 7.6a1.8 1.8 0 0 1-2.6-2.6l7.6-7.6a4 4 0 0 1 1.3-2.8z"
					/>
				</svg>
				Tools
			</a>
			<a href={resolve('/databases')} aria-current={at(/^\/databases/)}>
				<svg viewBox="0 0 24 24" aria-hidden="true">
					<ellipse cx="12" cy="5.5" rx="7.5" ry="2.75" />
					<path d="M4.5 5.5v13c0 1.5 3.4 2.75 7.5 2.75s7.5-1.25 7.5-2.75v-13" />
					<path d="M4.5 12c0 1.5 3.4 2.75 7.5 2.75s7.5-1.25 7.5-2.75" />
				</svg>
				Databases
			</a>
			<a href={resolve('/settings')} aria-current={at(/^\/settings/)}>
				<svg viewBox="0 0 24 24" aria-hidden="true">
					<path d="M4 7h9M17 7h3M4 17h3M11 17h9M15 4.5v5M9 14.5v5" />
				</svg>
				Settings
			</a>
			<button
				onclick={() => {
					more.hidePopover();
					document.getElementById('jobs')?.showPopover();
				}}
			>
				<svg viewBox="0 0 24 24" aria-hidden="true">
					<path d="M3 12h4l3-7 4 14 3-7h4" />
				</svg>
				Jobs
				{#if jobs > 0}<span class="count due">{jobs}</span>{/if}
			</button>
		</nav>
	</div>

	<main>
		{@render children()}
	</main>

	<Jobs bind:count={jobs} />
</div>

<style>
	.shell {
		--sidebar: 15rem;
		--inset: 1rem;
		display: grid;
		grid-template-columns: var(--sidebar) minmax(0, 1fr);
		min-height: 100svh;
		padding-left: calc(var(--inset) + env(safe-area-inset-left, 0px));
	}
	.collapsed {
		--sidebar: 3.75rem;
	}
	header {
		/* What's inside follows its width, whether the button or a small window narrowed it. */
		container: sidebar / inline-size;
		position: sticky;
		top: var(--inset);
		height: calc(100svh - 2 * var(--inset));
		margin: var(--inset) 0;
		display: flex;
		flex-direction: column;
		border-radius: var(--radius-l);
		overflow: hidden;
	}
	.brand {
		display: flex;
		align-items: center;
		gap: var(--space-1);
		padding: var(--space-2) var(--space-2) var(--space-2) var(--space-4);
	}
	.logo {
		flex: 1;
		display: flex;
		align-items: center;
		gap: 0.625rem;
		min-width: 0;
		color: var(--fg);
		font-size: var(--text-body);
		font-weight: 700;
		letter-spacing: -0.02em;
	}
	.logo:hover {
		text-decoration: none;
	}
	.logo img {
		flex: none;
	}
	.toggle,
	.add {
		display: grid;
		place-items: center;
		flex: none;
		width: var(--tap);
		height: var(--tap);
		padding: 0;
		border: none;
		border-radius: var(--radius-m);
		background: none;
		color: var(--fg-muted);
	}
	.toggle:hover:not(:disabled),
	.add:hover {
		background: rgb(255 255 255 / 0.1);
		color: var(--fg);
	}
	header nav {
		flex: 1;
		min-height: 0;
		display: flex;
		flex-direction: column;
	}
	.group {
		display: flex;
		flex-direction: column;
		gap: 2px;
		padding: var(--space-2);
	}
	/* On a phone only, in the bar of tabs. */
	.more,
	.sheet {
		display: none;
	}
	.databases {
		flex: 1;
		min-height: 0;
		overflow-y: auto;
		scrollbar-width: thin;
		scrollbar-color: rgb(255 255 255 / 0.2) transparent;
	}
	.group :is(a, button):not(.add) {
		position: relative;
		flex: none;
		display: flex;
		align-items: center;
		gap: 0.6875rem;
		min-height: var(--tap);
		padding: 0 var(--space-3);
		border-radius: var(--radius-m);
		color: var(--fg);
		font-size: var(--text-m);
		transition: background var(--ease);
	}
	.group button {
		width: 100%;
		border: none;
		background: none;
		font-weight: inherit;
		text-align: left;
	}
	.group :is(a, button):hover {
		text-decoration: none;
		background: rgb(255 255 255 / 0.08);
	}
	.group :is(a, button):not(.add)[aria-current='page'] {
		background: var(--glass-active);
		font-weight: 600;
	}
	.heading {
		display: flex;
		align-items: center;
	}
	.heading a:not(.add) {
		flex: 1;
		color: var(--fg-muted);
		font-size: var(--text-s);
		font-weight: 600;
	}
	.text {
		flex: 1;
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	svg {
		flex: none;
		width: 1.0625rem;
		height: 1.0625rem;
		fill: none;
		stroke: currentColor;
		stroke-width: 1.7;
		stroke-linecap: round;
		stroke-linejoin: round;
	}
	.group :is(a, button):not(.add) svg {
		color: var(--fg-muted);
	}
	.group :is(a, button):not(.add)[aria-current='page'] svg {
		color: var(--accent);
	}
	/* The section's heading needs no icon while its databases are listed under it. */
	.heading a:not(.add) svg {
		display: none;
	}
	.count {
		font-size: var(--text-s);
		font-weight: 500;
		color: var(--fg-muted);
	}
	.count.due {
		font-weight: 600;
		color: var(--accent);
	}

	/* Open: Jobs is an icon at the end of Settings' row. */
	@media (min-width: 761px) {
		@container sidebar (min-width: 6.01rem) {
			.end {
				flex-direction: row;
			}
			.end a:not(.add) {
				flex: 1;
			}
			.end button:not(.add) {
				gap: 0.375rem;
				width: auto;
			}
			.end button .text {
				display: none;
			}
		}
	}

	/* Collapsed: icons alone, with what's waiting as badges. */
	@container sidebar (max-width: 6rem) {
		.brand {
			flex-direction: column;
			padding: var(--space-3) 0 var(--space-2);
		}
		.logo {
			flex: none;
		}
		.text,
		.entry,
		.add {
			display: none !important;
		}
		.group {
			align-items: center;
		}
		.group :is(a, button):not(.add) {
			justify-content: center;
			width: var(--tap);
			min-height: var(--tap);
			padding: 0;
		}
		.heading a:not(.add) svg {
			display: block;
		}
		.heading a.within {
			background: var(--glass-active);
		}
		.heading a.within svg {
			color: var(--accent) !important;
		}
		svg {
			width: 1.25rem;
			height: 1.25rem;
		}
		.count.due {
			position: absolute;
			top: 1px;
			right: 0;
			min-width: 1.0625rem;
			padding: 0 0.3rem;
			border-radius: 0.55rem;
			background: var(--accent);
			color: var(--on-accent);
			font-size: var(--text-xs);
			font-weight: 700;
			line-height: 1.0625rem;
			text-align: center;
		}
	}

	main {
		min-width: 0;
		/* Scrolled to the end, the page's last panel lines up with the sidebar's bottom edge. */
		padding: var(--space-6) var(--space-6) var(--inset);
	}
	/* A board page fits the window: it sizes itself to end just above the bottom edge. */
	@media (min-width: 761px) {
		main:has(:global(.study)),
		main:has(:global(.library)) {
			padding: var(--inset) var(--space-4) 0;
		}
	}
	@media (max-width: 1100px) {
		.shell {
			--sidebar: 3.75rem;
		}
		.toggle {
			display: none;
		}
	}
	/* A phone: a glass pill of tabs at the bottom, the page passing underneath. */
	@media (max-width: 760px) {
		.shell {
			--bar: calc(4.75rem + env(safe-area-inset-bottom, 0px));
			grid-template-columns: minmax(0, 1fr);
			padding-left: 0;
		}
		header {
			position: fixed;
			z-index: 20;
			top: auto;
			right: calc(var(--space-3) + env(safe-area-inset-right, 0px));
			bottom: calc(var(--space-3) + env(safe-area-inset-bottom, 0px));
			left: calc(var(--space-3) + env(safe-area-inset-left, 0px));
			height: auto;
			margin: 0;
			border-radius: 999px;
		}
		.brand,
		.wide,
		.databases,
		.end {
			display: none !important;
		}
		header nav {
			flex-direction: row;
			padding: var(--space-1);
		}
		.group {
			display: contents;
		}
		.group a:not(.add),
		.more {
			position: relative;
			flex: 1 1 0;
			display: flex;
			flex-direction: column;
			align-items: center;
			justify-content: center;
			gap: 0;
			min-height: 3.25rem;
			padding: 0;
			border: none;
			border-radius: 999px;
			background: none;
			color: var(--fg);
			font-size: var(--text-xs);
			line-height: 1.4;
			font-weight: 500;
		}
		.more[aria-current='page'],
		.more[aria-expanded='true'] {
			background: var(--glass-active);
			font-weight: 600;
		}
		.more:hover:not(:disabled, [aria-current='page'], [aria-expanded='true']) {
			background: rgb(255 255 255 / 0.08);
		}
		.more[aria-current='page'] svg {
			color: var(--accent);
		}
		.group a:not(.add):not([aria-current='page']) svg {
			color: var(--fg);
		}
		.text {
			flex: none;
		}
		svg {
			width: 1.375rem;
			height: 1.375rem;
		}
		header .count.due {
			position: absolute;
			top: 0.125rem;
			left: calc(50% + 0.5rem);
			min-width: 1.125rem;
			padding: 0 0.3rem;
			border-radius: 999px;
			background: var(--accent);
			color: var(--on-accent);
			font-size: var(--text-xs);
			font-weight: 700;
			line-height: 1.125rem;
			text-align: center;
		}
		.sheet {
			inset: auto calc(var(--space-3) + env(safe-area-inset-right, 0px))
				calc(var(--bar) + var(--space-2)) auto;
			width: 14rem;
			margin: 0;
			padding: var(--space-2);
		}
		.sheet:popover-open {
			display: block;
		}
		.sheet nav {
			display: grid;
			gap: var(--space-1);
		}
		.sheet :is(a, button) {
			display: flex;
			align-items: center;
			justify-content: flex-start;
			gap: var(--space-3);
			width: 100%;
			min-height: 3rem;
			padding: 0 var(--space-3);
			border: none;
			border-radius: var(--radius-m);
			background: none;
			color: var(--fg);
			font-size: var(--text-body);
			font-weight: 500;
			text-decoration: none;
		}
		.sheet :is(a, button):hover:not(:disabled) {
			background: rgb(255 255 255 / 0.08);
		}
		.sheet a[aria-current='page'] {
			background: var(--glass-active);
			font-weight: 600;
		}
		.sheet .count {
			margin-left: auto;
			font-size: var(--text-m);
			color: var(--accent-text);
		}
		main {
			padding: calc(var(--space-4) + env(safe-area-inset-top, 0px))
				calc(var(--space-4) + env(safe-area-inset-right, 0px)) calc(var(--bar) + var(--space-6))
				calc(var(--space-4) + env(safe-area-inset-left, 0px));
		}
		/* A board takes nearly the whole width, on every page that has one. */
		main:has(:global(.study)) {
			padding-right: env(safe-area-inset-right, 0px);
			padding-left: env(safe-area-inset-left, 0px);
			padding-top: env(safe-area-inset-top, 0px);
		}
		.immersive header {
			display: none;
		}
		.immersive main {
			padding-bottom: calc(var(--space-6) + env(safe-area-inset-bottom, 0px));
		}
	}
</style>
