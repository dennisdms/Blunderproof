<script lang="ts">
	import '@fontsource/noto-sans-symbols-2/symbols-400.css';
	import favicon from '#lib/assets/favicon.svg';
	import Jobs from '#lib/components/Jobs.svelte';
	import { dragSidebar, formatSidebar, SIDEBAR_COOKIE } from '#lib/sidebar.js';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import '../app.css';
	import type { LayoutProps } from './$types';

	let { children, data }: LayoutProps = $props();

	// A deck's own pages give a phone's whole screen to the board, with a back button of their own.
	const immersive = $derived(/^\/decks\/(?!new$)[^/]+/.test(page.url.pathname));

	// svelte-ignore state_referenced_locally
	let sidebar = $state(data.sidebar);
	function remember() {
		document.cookie = `${SIDEBAR_COOKIE}=${formatSidebar(sidebar)}; path=/; max-age=31536000; samesite=lax`;
	}

	/** The sidebar's edge while it's held: where it was grabbed, and how wide the sidebar was. */
	let grab: { x: number; edge: number; width: number } | undefined;
	let dragged = false;
	let header: HTMLElement;
	function grabEdge(e: PointerEvent & { currentTarget: HTMLElement }) {
		if (e.button !== 0) return;
		e.currentTarget.setPointerCapture(e.pointerId);
		grab = { x: e.clientX, edge: header.offsetWidth, width: sidebar.width };
		dragged = false;
	}
	function dragEdge(e: PointerEvent) {
		if (!grab) return;
		const moved = e.clientX - grab.x;
		// A click may wobble a little.
		if (!dragged && Math.abs(moved) < 4) return;
		dragged = true;
		sidebar = dragSidebar(grab.edge + moved, grab.width);
	}
	function releaseEdge() {
		if (grab && dragged) remember();
		grab = undefined;
	}
	function toggle(e: MouseEvent) {
		// Letting go after a drag also clicks; a key press has no detail and always counts.
		if (dragged && e.detail > 0) return;
		sidebar.collapsed = !sidebar.collapsed;
		remember();
	}

	// svelte-ignore state_referenced_locally
	let jobs = $state(data.jobs);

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

<div
	class="shell"
	class:immersive
	class:collapsed={sidebar.collapsed}
	style:--width="{sidebar.width}px"
>
	<header bind:this={header}>
		<div class="brand">
			<a class="logo" href={resolve('/')} title="Blunderproof">
				<img src={favicon} alt="" width="24" height="24" />
				<span class="text">Blunderproof</span>
			</a>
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
						<svg viewBox="0 0 24 24" aria-hidden="true">
							<ellipse cx="12" cy="5.5" rx="7.5" ry="2.75" />
							<path d="M4.5 5.5v13c0 1.5 3.4 2.75 7.5 2.75s7.5-1.25 7.5-2.75v-13" />
							<path d="M4.5 12c0 1.5 3.4 2.75 7.5 2.75s7.5-1.25 7.5-2.75" />
						</svg>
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
		</nav>
	</header>
	<button
		class="edge"
		onpointerdown={grabEdge}
		onpointermove={dragEdge}
		onpointerup={releaseEdge}
		onpointercancel={releaseEdge}
		onclick={toggle}
		aria-label={sidebar.collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
		title="{sidebar.collapsed ? 'Expand' : 'Collapse'} sidebar, or drag to resize"
	>
		<svg viewBox="0 0 24 24" aria-hidden="true">
			<rect x="4" y="5" width="16" height="14" rx="2" />
			<path d="M9.5 5v14" />
		</svg>
	</button>

	<main>
		{@render children()}
	</main>

	<Jobs bind:count={jobs} />
</div>

<style>
	.shell {
		--sidebar: var(--width);
		--inset: 0.875rem;
		display: grid;
		grid-template-columns: var(--sidebar) minmax(0, 1fr);
		/* With a page's own padding, room for the edge's icon. */
		column-gap: var(--space-2);
		min-height: 100svh;
		padding-left: var(--inset);
	}
	.collapsed {
		--sidebar: 3.75rem;
	}
	header {
		/* What's inside follows its width, whether its edge or a small window narrowed it. */
		container: sidebar / inline-size;
		position: sticky;
		top: var(--inset);
		height: calc(100svh - 2 * var(--inset));
		margin: var(--inset) 0;
		display: flex;
		flex-direction: column;
		border: 1px solid var(--border);
		border-radius: var(--radius-l);
		background: var(--bg-panel);
		overflow: hidden;
	}
	.brand {
		display: flex;
		align-items: center;
		flex: none;
		height: 3.0625rem;
		padding: 0 var(--space-4);
		border-bottom: 1px solid var(--border);
	}
	.logo {
		flex: 1;
		display: flex;
		align-items: center;
		gap: 0.625rem;
		min-width: 0;
		color: var(--fg);
		font-size: 1.0625rem;
		font-weight: 700;
		letter-spacing: -0.02em;
	}
	.logo:hover {
		text-decoration: none;
	}
	.logo img {
		flex: none;
	}
	.add {
		display: grid;
		place-items: center;
		flex: none;
		width: 2rem;
		height: 2rem;
		padding: 0;
		border: none;
		border-radius: var(--radius);
		background: none;
		color: var(--fg-muted);
	}
	.add:hover {
		background: var(--bg-raised);
		color: var(--fg);
	}
	/* The gap right of the sidebar: click to collapse or expand, drag to resize. */
	.edge {
		position: fixed;
		z-index: 10;
		top: var(--inset);
		bottom: var(--inset);
		left: calc(var(--inset) + var(--sidebar));
		display: flex;
		justify-content: center;
		width: 1.5rem;
		/* The icon is level with the logo. */
		padding: 0.90625rem 0 0;
		border: none;
		background: none;
		color: var(--fg-muted);
		cursor: col-resize;
		touch-action: none;
		user-select: none;
	}
	.edge svg {
		width: 1.25rem;
		height: 1.25rem;
	}
	.edge:hover:not(:disabled) {
		background: none;
		color: var(--fg);
	}
	nav {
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
	.group + .group {
		border-top: 1px solid var(--border);
	}
	.databases {
		flex: 1;
		min-height: 0;
		overflow-y: auto;
		scrollbar-width: thin;
		scrollbar-color: var(--bg-hover) transparent;
	}
	.group :is(a, button):not(.add) {
		position: relative;
		flex: none;
		display: flex;
		align-items: center;
		gap: 0.6875rem;
		min-height: 2.125rem;
		padding: 0 0.625rem;
		border-radius: var(--radius);
		color: var(--fg);
		font-size: 0.875rem;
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
		background: var(--bg-raised);
	}
	.group :is(a, button):not(.add)[aria-current='page'] {
		background: var(--bg-raised);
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
			justify-content: center;
			padding: 0;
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
			width: 2.625rem;
			min-height: 2.5rem;
			padding: 0;
		}
		.heading a:not(.add) svg {
			display: block;
		}
		.heading a.within {
			background: var(--bg-raised);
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
			padding: 0 0.25rem;
			border-radius: 0.55rem;
			background: var(--accent);
			color: var(--on-accent);
			font-size: 0.6875rem;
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
			column-gap: 0;
		}
		.edge {
			display: none;
		}
	}
	/* A phone: a glass bar of tabs at the bottom, the page passing underneath. */
	@media (max-width: 760px) {
		.shell {
			grid-template-columns: minmax(0, 1fr);
			padding-left: 0;
		}
		header {
			position: fixed;
			z-index: 20;
			top: auto;
			right: var(--space-3);
			bottom: calc(var(--space-3) + env(safe-area-inset-bottom, 0px));
			left: var(--space-3);
			height: auto;
			margin: 0;
			border-color: var(--border-strong);
			border-radius: 1.25rem;
			background: var(--glass);
			-webkit-backdrop-filter: blur(20px) saturate(150%);
			backdrop-filter: blur(20px) saturate(150%);
		}
		.brand,
		.entry,
		.add {
			display: none !important;
		}
		nav {
			flex-direction: row;
			padding: var(--space-1);
		}
		.group,
		.heading {
			display: contents;
		}
		.group :is(a, button):not(.add) {
			/* A long label gets more room than a short one, so all seven fit. */
			flex: 1 1 auto;
			width: auto;
			flex-direction: column;
			justify-content: center;
			gap: 2px;
			min-height: 3.25rem;
			padding: 0;
			border-radius: 1rem;
			color: var(--fg-muted);
			font-size: 0.6875rem;
			line-height: 1.5;
			font-weight: 500;
		}
		.group :is(a, button):not(.add)[aria-current='page'],
		.group a.within {
			background: rgb(128 120 110 / 0.22);
			color: var(--fg);
		}
		.group a.within svg {
			color: var(--accent) !important;
		}
		.heading a:not(.add) svg {
			display: block;
		}
		.text {
			flex: none;
		}
		svg {
			width: 1.3125rem;
			height: 1.3125rem;
		}
		.count.due {
			position: absolute;
			top: 0.25rem;
			left: calc(50% + 0.5rem);
			min-width: 1.0625rem;
			padding: 0 0.25rem;
			border-radius: 0.55rem;
			background: var(--accent);
			color: var(--on-accent);
			font-size: 0.6875rem;
			font-weight: 700;
			line-height: 1.0625rem;
			text-align: center;
		}
		main {
			padding: var(--space-4) var(--space-4) 6.5rem;
		}
		/* A board goes edge to edge, on every page that has one. */
		main:has(:global(.study)) {
			padding: 0 0 6.5rem;
		}
		.immersive header {
			display: none;
		}
		.immersive main {
			padding: 0 0 var(--space-6);
		}
	}
</style>
