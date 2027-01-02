<script lang="ts">
	import SplitBar from '#lib/components/SplitBar.svelte';
	import { SvelteURL } from 'svelte/reactivity';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { STATS_RANGES, type StatsRange } from '#lib/accuracy.js';
	import Back from '#lib/components/Back.svelte';
	import { KINDS, type TacticKind } from '#lib/tactics.js';
	import { TIME_CLASS_LABELS } from '#lib/targets.js';
	import type { PageProps } from './$types';
	import GameBars from './GameBars.svelte';
	import MotifBars from './MotifBars.svelte';
	import Position from './Position.svelte';
	import TooFew from './TooFew.svelte';
	import { WAYS, type Way } from './ways';

	let { data }: PageProps = $props();

	const d = $derived(data.database);
	const t = $derived(data.tactics);

	const percent = (n: number | undefined) => (n === undefined ? '—' : `${Math.round(n)}%`);
	/** What a range is compared with. */
	const BEFORE: Record<StatsRange, string> = {
		all: '',
		latest: '30 games before',
		week: '7 days before',
		month: '30 days before',
		quarter: '90 days before',
		year: 'year before'
	};
	/** The player's side of it, and the opponents'. */
	const headlines = $derived(
		t.enough
			? [
					{
						value: percent(t.found),
						of: `of ${d.mine ? 'your ' : ''}chances found`,
						before: t.before && percent(t.before.found)
					},
					{
						value: t.allowed.toFixed(1),
						of: 'allowed per game',
						before: t.before?.allowed.toFixed(1)
					}
				]
			: []
	);

	/** How many positions show at first, and how many more each time. */
	const SOME = 12;
	/** What the positions are narrowed to. */
	let way = $state<Way>();
	let kind = $state<TacticKind>();
	let order = $state<'latest' | 'costliest'>('latest');
	const matching = $derived.by(() => {
		const all = (t.enough ? t.positions : []).filter(
			(p) =>
				(!way || (way === 'allowed') === (p.outcome === 'allowed')) && (!kind || p.kind === kind)
		);
		return order === 'latest' ? all : all.toSorted((a, b) => b.cost - a.cost);
	});
	/** Starts over whenever what it lists changes. */
	let most = $derived((void matching, SOME));
	let positions = $state<HTMLElement>();
	function show(k: TacticKind, w: Way) {
		kind = k;
		way = w;
		positions?.scrollIntoView({ behavior: 'smooth' });
	}

	function setFilter(name: 'time' | 'range', value: string) {
		const url = new SvelteURL(page.url.href);
		if (value) url.searchParams.set(name, value);
		else url.searchParams.delete(name);
		// eslint-disable-next-line svelte/no-navigation-without-resolve -- this page
		void goto(url, { reset: false, replace: true });
	}
</script>

<svelte:head><title>Tactics · {d.name} · Blunderproof</title></svelte:head>

<div class="top">
	<Back href="{resolve('/databases/[id]', { id: d.id })}?view=stats" label="Stats" />
	<h1>Tactics</h1>
	<div class="filters">
		{#if data.speeds.length > 1}
			<select
				aria-label="Time control"
				value={data.time ?? ''}
				onchange={(e) => setFilter('time', e.currentTarget.value)}
			>
				<option value="">Any time control</option>
				{#each data.speeds as s (s)}<option value={s}>{TIME_CLASS_LABELS[s]}</option>{/each}
			</select>
		{/if}
		<select
			aria-label="Games the stats cover"
			value={data.range}
			onchange={(e) => setFilter('range', e.currentTarget.value)}
		>
			{#each STATS_RANGES as r (r.id)}<option value={r.id}>{r.label}</option>{/each}
		</select>
	</div>
</div>

{#if t.enough}
	<div class="cards">
		<section class="card wide" aria-labelledby="games">
			<header>
				<h2 id="games">Game by game</h2>
				<span class="legend muted">
					<span class="good">Found</span>
					<span class="even">Missed</span>
					<span class="bad">Allowed</span>
				</span>
			</header>
			<div class="games">
				<div class="headlines">
					{#each headlines as h (h.of)}
						<p>
							<strong>{h.value}</strong>
							{h.of}
							{#if h.before}<span class="muted">{h.before} in the {BEFORE[data.range]}</span>{/if}
						</p>
					{/each}
				</div>
				<GameBars
					games={t.perGame.map((g) => ({ good: g.found, even: g.missed, bad: g.allowed }))}
					label="Tactics found, missed and allowed, game by game"
				/>
			</div>
		</section>

		<section class="card wide" aria-labelledby="motifs">
			<header>
				<h2 id="motifs">Motifs</h2>
				<span class="muted">{t.games} analysed games</span>
			</header>
			<MotifBars motifs={t.motifs} onpick={show} />
		</section>

		<section class="card" aria-labelledby="losses">
			<header>
				<h2 id="losses">Losses decided by a tactic</h2>
				<span class="muted">{t.losses.decided} of {t.losses.all}</span>
			</header>
			<p class="loss">
				<strong>
					{percent(t.losses.all ? (100 * t.losses.decided) / t.losses.all : undefined)}
				</strong>
				of {d.mine ? 'your ' : ''}losses
			</p>
			<SplitBar bad={t.losses.decided} rest={t.losses.all - t.losses.decided} />
		</section>
		<section class="card" aria-labelledby="damage">
			<header>
				<h2 id="damage">Damage</h2>
				<span class="muted">winning chances lost per game</span>
			</header>
			<dl class="bars">
				{#each WAYS as w (w.id)}
					<dt>{w.label}</dt>
					<dd>
						<SplitBar
							{...{ [w.id === 'missed' ? 'even' : 'bad']: t.cost[w.id] }}
							rest={Math.max(0, 100 - t.cost[w.id])}
						/>
					</dd>
					<dd class="value">{percent(t.cost[w.id])}</dd>
				{/each}
			</dl>
		</section>

		<section class="card wide" aria-labelledby="positions" bind:this={positions}>
			<header>
				<h2 id="positions">From {d.mine ? 'your' : 'the'} games</h2>
				<span class="muted">{matching.length}</span>
			</header>
			<div class="narrow">
				<div class="segmented inset" role="group" aria-label="Allowed or missed">
					<button aria-current={way ? undefined : 'page'} onclick={() => (way = undefined)}>
						All
					</button>
					{#each WAYS as w (w.id)}
						<button aria-current={way === w.id ? 'page' : undefined} onclick={() => (way = w.id)}>
							{w.label}
						</button>
					{/each}
				</div>
				<div class="selects">
					<select
						aria-label="Kind of tactic"
						value={kind ?? ''}
						onchange={(e) =>
							(kind = (e.currentTarget.value || undefined) as TacticKind | undefined)}
					>
						<option value="">Any tactic</option>
						{#each t.motifs as k (k.kind)}<option value={k.kind}>
								{KINDS[k.kind].label}
							</option>{/each}
					</select>
					<select aria-label="Order" bind:value={order}>
						<option value="latest">Latest first</option>
						<option value="costliest">Costliest first</option>
					</select>
				</div>
			</div>
			{#if matching.length > 0}
				<div class="grid">
					{#each matching.slice(0, most) as p (p.id)}
						<Position
							position={p}
							player={d.mine ? undefined : d.username}
							cost={order === 'costliest'}
							href="{resolve('/databases/[id]/games/[game]', {
								id: d.id,
								game: p.game
							})}?ply={p.ply}"
						/>
					{/each}
				</div>
				{#if matching.length > most}
					<button class="more" onclick={() => (most += SOME)}>Show more</button>
				{/if}
			{:else}
				<p class="muted">No positions like that in these games.</p>
			{/if}
		</section>
	</div>
{:else}
	<section class="card">
		<TooFew games={t.games} range={data.range} player={d.username} mine={d.mine} />
	</section>
{/if}

<style>
	.top {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-3);
		margin-bottom: var(--space-4);
	}
	h1 {
		margin: 0;
	}
	.filters {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2);
		margin-left: auto;
		font-size: var(--text-s);
	}
	.cards {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: var(--space-4);
	}
	.wide {
		grid-column: 1 / -1;
	}
	#positions {
		scroll-margin-top: var(--space-4);
	}
	dl {
		margin: 0;
	}
	dd {
		margin: 0;
	}
	/* How often, and each game's. */
	.games {
		display: flex;
		gap: var(--space-6);
	}
	.headlines {
		flex: none;
		display: grid;
		gap: var(--space-4);
		width: 11rem;
		font-size: var(--text-s);
	}
	.headlines p {
		margin: 0;
	}
	.headlines strong {
		display: block;
		font-size: 2rem;
		line-height: 1.15;
		letter-spacing: -0.03em;
	}
	.headlines .muted {
		display: block;
	}
	header:has(.legend) {
		flex-wrap: wrap;
	}
	.legend {
		display: flex;
		gap: var(--space-4);
		white-space: nowrap;
	}
	.legend > ::before {
		content: '';
		display: inline-block;
		width: 0.5rem;
		height: 0.5rem;
		margin-right: 0.375rem;
		border-radius: 2px;
		background: var(--accent);
	}
	.legend > .even::before {
		background: var(--fg-faint);
	}
	.legend > .bad::before {
		background: var(--lost);
	}
	.loss {
		margin: 0 0 var(--space-2);
		font-size: var(--text-s);
	}
	.loss strong {
		margin-right: var(--space-1);
		font-size: 2rem;
		line-height: 1.1;
		letter-spacing: -0.03em;
	}
	.value {
		font-weight: 700;
		text-align: right;
	}
	.bars {
		display: grid;
		grid-template-columns: auto 1fr auto;
		align-items: center;
		gap: var(--space-2) var(--space-3);
		font-size: var(--text-s);
	}
	.narrow {
		display: flex;
		flex-wrap: wrap;
		justify-content: space-between;
		gap: var(--space-2);
		margin-bottom: var(--space-4);
		font-size: var(--text-s);
	}
	.selects {
		display: flex;
		gap: var(--space-2);
	}
	.grid {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(13rem, 1fr));
		gap: var(--space-6) var(--space-4);
	}
	.card > p {
		margin: 0;
	}
	.more {
		margin-top: var(--space-4);
		align-self: center;
	}
	@media (max-width: 760px) {
		.filters {
			width: 100%;
			margin-left: 0;
		}
		.cards {
			grid-template-columns: minmax(0, 1fr);
		}
		.games {
			flex-direction: column;
			gap: var(--space-4);
		}
		.headlines {
			grid-template-columns: repeat(2, minmax(0, 1fr));
			width: auto;
		}
		.selects {
			flex: 1 1 100%;
			min-width: 0;
		}
		.selects select {
			flex: 1;
			min-width: 0;
		}
		.value {
			min-width: 2.5rem;
		}
		.grid {
			grid-template-columns: repeat(2, minmax(0, 1fr));
			gap: var(--space-4) var(--space-3);
		}
	}
</style>
