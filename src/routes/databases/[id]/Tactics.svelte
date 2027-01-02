<script lang="ts">
	import type { StatsRange } from '#lib/accuracy.js';
	import type { PageData } from './$types';
	import MotifBars from './tactics/MotifBars.svelte';
	import TooFew from './tactics/TooFew.svelte';

	/** How many tactics are found and allowed, in short; the page it links to goes into them. */
	interface Props {
		tactics: NonNullable<PageData['stats']>['tactics'];
		range: StatsRange;
		player: string;
		/** The player is the user. */
		mine: boolean;
		href: string;
	}
	let { tactics: t, range, player, mine, href }: Props = $props();
</script>

<section class="card" aria-labelledby="tactics">
	<header>
		<h2 id="tactics">Tactics</h2>
		{#if t.enough}
			<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- resolved by the page -->
			<a {href}>In depth ›</a>
		{/if}
	</header>
	{#if t.enough}
		<div class="columns">
			<div class="figures">
				<p>
					<strong>{t.found === undefined ? '—' : `${Math.round(t.found)}%`}</strong>
					of {mine ? 'your ' : ''}chances found
				</p>
				<p>
					<strong>{t.allowed.toFixed(1)}</strong>
					allowed per game
				</p>
			</div>
			<div><MotifBars motifs={t.motifs.slice(0, 3)} /></div>
		</div>
	{:else}
		<TooFew games={t.games} {range} {player} {mine} />
	{/if}
</section>

<style>
	.columns {
		display: grid;
		grid-template-columns: auto minmax(0, 1fr);
		gap: var(--space-4) var(--space-12);
	}
	.figures {
		display: grid;
		align-content: start;
		gap: var(--space-4);
	}
	p {
		margin: 0;
		font-size: var(--text-s);
	}
	strong {
		display: block;
		font-size: 2rem;
		line-height: 1.15;
		letter-spacing: -0.03em;
	}
	@media (max-width: 760px) {
		.columns {
			grid-template-columns: minmax(0, 1fr);
		}
		.figures {
			grid-template-columns: repeat(2, minmax(0, 1fr));
		}
	}
</style>
