<script lang="ts">
	import { makeFen } from 'chessops/fen';
	import type { Color } from 'chessops/types';
	import { makeUci } from 'chessops/util';
	import type { StatsRange } from '#lib/accuracy.js';
	import MiniBoard from '#lib/components/MiniBoard.svelte';
	import San from '#lib/components/San.svelte';
	import {
		followLine,
		HOLE,
		numbered,
		RADIUS,
		sunburst,
		type OpeningTree
	} from '#lib/opening-tree.js';

	/** What the player opens with: a sunburst of their moves, with a board for the one pointed at. */
	interface Props {
		trees: Record<Color, OpeningTree>;
		range: StatsRange;
		player: string;
	}
	let { trees, range, player }: Props = $props();

	const SIDES = ['white', 'black'] as const;
	const LABELS = { white: 'As White', black: 'As Black' };

	let picked = $state<Color>();
	/** The color looked at: the one picked, or the one with games. */
	const side = $derived(picked ?? (trees.white.games || !trees.black.games ? 'white' : 'black'));
	const tree = $derived(trees[side]);
	const slices = $derived(sunburst(tree));

	/** The line gone to. */
	let chosen = $state.raw<string[]>([]);
	/** The line under the pointer, or focused, and where: its board shows there. */
	let pointed = $state.raw<{ sans: string[]; x: number; y: number }>();
	/** The larger view is open. */
	let expanded = $state(false);

	const line = $derived(followLine(tree, chosen));
	/** The line lit up on the sunburst. */
	const lit = $derived(pointed ? followLine(tree, pointed.sans) : line);
	const litId = $derived(lit.sans.join(' '));
	const isLit = (id: string) =>
		!litId || id === litId || litId.startsWith(`${id} `) || id.startsWith(`${litId} `);

	const point = (sans: string[], e: MouseEvent) => (pointed = { sans, x: e.clientX, y: e.clientY });
	const leave = () => (pointed = undefined);
	function go(sans: string[]) {
		chosen = sans;
		leave();
	}

	const TIP = { width: 208, height: 290, gap: 18 };
	/** Beside the pointer; where there's no room, as on a phone, over or under it. */
	function place({ x, y }: { x: number; y: number }) {
		const { width, height, gap } = TIP;
		const within = (v: number, most: number) => Math.max(8, Math.min(v, most - 8));
		let left = x + gap;
		let top = y - height / 2;
		if (left + width > innerWidth - 8) left = x - gap - width;
		if (left < 8) {
			left = x - width / 2;
			top = y - gap - height;
			if (top < 8) top = y + gap;
		}
		return `left: ${within(left, innerWidth - width)}px; top: ${within(top, innerHeight - height)}px`;
	}

	const share = (n: OpeningTree) => `${Math.round((100 * n.won) / n.games)}%`;
	const games = (n: number) => `${n} game${n === 1 ? '' : 's'}`;
</script>

<!-- A tapped slice's board stays until the next touch or scroll. -->
<svelte:window onpointerdown={leave} onscroll={leave} />

{#snippet sides()}
	<div class="sides" role="group" aria-label="Color played">
		{#each SIDES as s (s)}
			<button
				aria-pressed={side === s}
				onclick={() => {
					picked = s;
					go([]);
				}}
			>
				{LABELS[s]}
			</button>
		{/each}
	</div>
{/snippet}

{#snippet chart()}
	<div class="chart">
		<!-- The moves beside it do the same by keyboard. -->
		<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
		<svg
			viewBox="{-RADIUS} {-RADIUS} {2 * RADIUS} {2 * RADIUS}"
			role="img"
			aria-label="{player}’s first moves {LABELS[side].toLowerCase()}"
			onpointerleave={leave}
		>
			{#each slices as s (s.id)}
				<path
					class={s.hue}
					class:reply={s.sans.length % 2 === 0}
					class:dim={!isLit(s.id)}
					class:lit={s.id === litId}
					data-line={s.id}
					style:--depth={s.sans.length}
					d={s.d}
					onpointermove={(e) => {
						if (e.pointerType === 'mouse') point(s.sans, e);
					}}
					onpointerleave={leave}
					onclick={(e) => {
						chosen = s.sans;
						point(s.sans, e);
					}}
				/>
			{/each}
			<g class="labels">
				{#each slices as s (s.id)}
					{#if s.label}
						<text
							x={s.label.x}
							y={s.label.y}
							class:dim={!isLit(s.id)}
							class:deep={s.sans.length > 3}
						>
							{s.node.san}
						</text>
					{/if}
				{/each}
			</g>
			<g class="middle" class:back={line.sans.length > 0} onclick={() => go([])}>
				<circle r={HOLE - 3} />
				<text class="share" y="-4">{share(lit.node)}</text>
				<text class="of" y="24">won of {games(lit.node.games)}</text>
			</g>
		</svg>
	</div>
{/snippet}

{#snippet moves()}
	<div class="moves">
		<div>
			<h3>{line.name ?? (line.sans.length ? 'Unnamed opening' : 'All games')}</h3>
			<p class="muted">
				{games(line.node.games)}: {line.node.won} won, {line.node.drawn} drawn, {line.node.lost} lost
			</p>
		</div>
		{#if line.sans.length > 0}
			<ol class="line" aria-label="Moves so far">
				<li><button onclick={() => go([])}>Start</button></li>
				{#each line.sans as san, i (i)}
					<li>
						<button
							class:current={i === line.sans.length - 1}
							onclick={() => go(line.sans.slice(0, i + 1))}
						>
							{numbered('', i + 1)}<San {san} />
						</button>
					</li>
				{/each}
			</ol>
		{/if}
		{#if line.node.children.length > 0}
			<ul class="next" aria-label="Next moves">
				{#each line.node.children as c (c.san)}
					{@const sans = [...line.sans, c.san]}
					<li>
						<button
							onpointermove={(e) => {
								if (e.pointerType === 'mouse') point(sans, e);
							}}
							onpointerleave={leave}
							onfocus={(e) => {
								if (!e.currentTarget.matches(':focus-visible')) return;
								const row = e.currentTarget.getBoundingClientRect();
								pointed = { sans, x: row.right, y: row.top + row.height / 2 };
							}}
							onblur={leave}
							onclick={() => go(sans)}
						>
							<b>{numbered('', sans.length)}<San san={c.san} /></b>
							<span>{games(c.games)}</span>
							<span>{share(c)} won</span>
						</button>
					</li>
				{/each}
			</ul>
		{:else}
			<p class="muted">
				{line.node.games === 1 ? 'Only one game went this way.' : 'This is as far as lines go.'}
			</p>
		{/if}
	</div>
{/snippet}

<section class="card" aria-labelledby="openings">
	<header>
		<h2 id="openings">Openings</h2>
		{#if trees.white.games + trees.black.games > 0}
			<div class="tools">
				{@render sides()}
				{#if tree.games > 0}
					<button
						class="icon"
						aria-label="Expand openings"
						title="Expand"
						onclick={() => (expanded = true)}
					>
						<svg viewBox="0 0 24 24" aria-hidden="true">
							<path d="M15 3h6v6M21 3l-7 7M9 21H3v-6M3 21l7-7" />
						</svg>
					</button>
				{/if}
			</div>
		{/if}
	</header>
	{#if tree.games > 0}
		{@render chart()}
		{@render moves()}
	{:else if trees.white.games + trees.black.games > 0}
		<p class="muted">No finished games {LABELS[side].toLowerCase()} in this time.</p>
	{:else if range !== 'latest'}
		<p class="muted">No finished games in this time.</p>
	{:else}
		<p class="muted">Finished games show here by the moves they opened with.</p>
	{/if}
</section>

{#if expanded && tree.games > 0}
	<!-- Escape closes it too. -->
	<dialog
		{@attach (el: HTMLDialogElement) => el.showModal()}
		aria-labelledby="openings-large"
		onclose={() => {
			expanded = false;
			leave();
		}}
		onclick={(e) => {
			if (e.target === e.currentTarget) e.currentTarget.close();
		}}
		onscroll={leave}
	>
		<div class="large">
			<header>
				<h2 id="openings-large">Openings</h2>
				<div class="tools">
					{@render sides()}
					<button
						class="icon"
						aria-label="Close"
						title="Close"
						onclick={(e) => e.currentTarget.closest('dialog')?.close()}
					>
						<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
					</button>
				</div>
			</header>
			<div class="both">
				{@render chart()}
				{@render moves()}
			</div>
		</div>
	</dialog>
{/if}

{#if pointed && lit.sans.length > 0}
	{#key expanded}
		<!-- A popover, to be over the larger view as well. -->
		<div
			class="tip"
			popover="manual"
			style={place(pointed)}
			{@attach (el: HTMLElement) => el.showPopover()}
			data-testid="opening-board"
		>
			<MiniBoard
				fen={makeFen(lit.pos.toSetup())}
				lastMove={lit.lastMove && makeUci(lit.lastMove)}
				orientation={side}
			/>
			<strong>{numbered('', lit.sans.length)}<San san={lit.sans.at(-1)!} /></strong>
			<span>{lit.name ?? 'Unnamed opening'}</span>
			<span class="muted">{games(lit.node.games)}, {share(lit.node)} won</span>
		</div>
	{/key}
{/if}

<style>
	.card {
		align-self: start;
	}
	.tools,
	.sides {
		display: flex;
		gap: var(--space-1);
	}
	.tools button {
		padding: 0 var(--space-3);
		white-space: nowrap;
		border-color: transparent;
		background: none;
		color: var(--fg-muted);
		font-size: var(--text-s);
	}
	.tools button:hover {
		color: var(--fg);
	}
	.tools button[aria-pressed='true'] {
		background: var(--accent-wash);
		color: var(--fg);
	}
	.tools .icon {
		display: grid;
		place-items: center;
		width: var(--tap);
		padding: 0;
	}
	.icon svg {
		width: 1.125rem;
		height: 1.125rem;
		fill: none;
		stroke: currentColor;
		stroke-width: 2;
		stroke-linecap: round;
		stroke-linejoin: round;
	}
	.chart {
		container-type: inline-size;
		width: 100%;
		max-width: 20rem;
		margin: 0 auto var(--space-4);
	}
	.chart svg {
		display: block;
		width: 100%;
	}

	/* Each first move's color, dark enough for its name in white. White's moves are lighter than Black's. */
	.blue {
		--hue: #4b80b8;
	}
	.gold {
		--hue: #a8862c;
	}
	.cyan {
		--hue: #24919a;
	}
	.grey {
		--hue: #76818f;
	}
	.violet {
		--hue: #8872c2;
	}
	.chart path {
		fill: color-mix(in oklab, var(--hue) calc(100% - var(--depth) * 2%), var(--bg-deep));
		stroke: var(--bg-panel);
		stroke-width: 1;
		cursor: pointer;
		transition: opacity 0.12s ease-out;
	}
	.chart path.reply {
		fill: color-mix(in oklab, var(--hue) calc(76% - var(--depth) * 2%), var(--bg-deep));
	}
	.chart path.dim {
		opacity: 0.25;
	}
	.chart path.lit {
		stroke: var(--fg);
		stroke-width: 2;
	}
	text {
		text-anchor: middle;
		dominant-baseline: central;
		pointer-events: none;
	}
	.labels text {
		font-size: 12px;
		font-weight: 500;
		fill: #fff;
	}
	.labels .dim {
		opacity: 0.4;
	}
	.middle circle {
		fill: transparent;
	}
	.middle.back {
		cursor: pointer;
	}
	.share {
		font-size: 40px;
		font-weight: 600;
		letter-spacing: -0.03em;
		fill: var(--fg);
	}
	.of {
		font-size: 13px;
		fill: var(--fg-muted);
	}
	/* Drawn at about half size, its text is larger, and only where there's room. */
	@container (max-width: 28rem) {
		.labels text {
			font-size: 19px;
		}
		.labels .deep,
		.of {
			display: none;
		}
		.share {
			font-size: 52px;
			translate: 0 6px;
		}
	}

	.moves {
		display: grid;
		gap: var(--space-2);
		min-width: 0;
	}
	h3 {
		margin: 0;
		font-size: var(--text-m);
	}
	.moves p {
		margin: 0;
		font-size: var(--text-s);
	}
	ol,
	ul {
		list-style: none;
		margin: 0;
		padding: 0;
	}
	.line {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-1);
	}
	.line button {
		min-height: 0;
		padding: var(--space-1) var(--space-2);
		border-color: transparent;
		background: none;
		font-size: var(--text-s);
		color: var(--fg-muted);
	}
	.line .current {
		background: var(--accent-wash);
		color: var(--fg);
	}
	.next {
		max-height: 11rem;
		overflow-y: auto;
	}
	.next button {
		display: grid;
		grid-template-columns: minmax(0, 1fr) auto 5rem;
		align-items: center;
		gap: var(--space-3);
		width: 100%;
		padding: var(--space-1) var(--space-2);
		border-color: transparent;
		background: none;
		font-size: var(--text-s);
		text-align: left;
	}
	@media (pointer: fine) {
		.next button {
			min-height: 2rem;
		}
	}
	.next button:is(:hover, :focus-visible) {
		background: var(--bg-raised);
	}
	.next span {
		color: var(--fg-muted);
	}
	.next span:last-child {
		text-align: right;
	}

	dialog {
		width: min(72rem, 100vw - 2rem);
		max-width: none;
		max-height: calc(100dvh - 2rem);
		padding: 0;
		overflow-y: auto;
		border: 1px solid var(--border-strong);
		border-radius: var(--radius-l);
		background: var(--bg-panel);
		color: var(--fg);
	}
	dialog::backdrop {
		background: rgb(10 15 24 / 0.75);
	}
	.large {
		padding: var(--space-4);
	}
	.large header {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-3);
		margin-bottom: var(--space-3);
	}
	.large h2 {
		margin: 0;
		font-size: var(--text-body);
		color: var(--fg);
	}
	.both {
		display: grid;
		grid-template-columns: minmax(0, 1fr) 18rem;
		gap: var(--space-6);
		align-items: start;
	}
	.large .chart {
		max-width: calc(100dvh - 9rem);
		margin-bottom: 0;
	}
	.large .next {
		max-height: 60dvh;
	}
	@media (max-width: 760px) {
		.both {
			grid-template-columns: minmax(0, 1fr);
		}
		.large .chart {
			max-width: none;
		}
	}

	.tip {
		position: fixed;
		inset: auto;
		width: 13rem;
		margin: 0;
		padding: var(--space-2);
		border: 1px solid var(--border-strong);
		border-radius: var(--radius-m);
		background: var(--bg-raised);
		box-shadow: 0 8px 32px rgb(0 0 0 / 0.45);
		color: var(--fg);
		font-size: var(--text-s);
		pointer-events: none;
	}
	.tip strong,
	.tip > span:not(:first-child) {
		display: block;
	}
	.tip strong {
		margin-top: var(--space-2);
	}
	@media (prefers-reduced-motion: reduce) {
		.chart path {
			transition: none;
		}
	}
</style>
