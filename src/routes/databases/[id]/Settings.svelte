<script lang="ts">
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import { leaving } from '#lib/trail.svelte.js';
	import type { PageData, SubmitFunction } from './$types';

	/** A gear that opens a database's settings: whether its games are yours, what it does by itself, analysing all its games, deleting it. */
	let { data }: { data: PageData } = $props();

	const d = $derived(data.database);
	// The engine picked, kept while the page refreshes: only another usual one changes it.
	const usualEngine = $derived(d.analysisEngine ?? data.searchers[0]?.id);
	let engine = $derived(usualEngine);
	const toAnalyse = $derived((engine && data.toAnalyse[engine]) || 0);

	/** Asking whether to delete it, until the settings close. */
	let confirming = $state(false);

	/** Saves without resetting the form, which would flip its switches back for a moment. */
	const keep: SubmitFunction =
		() =>
		({ update }) =>
			update({ reset: false });

	/** Saves the analysing and Inbox switches. The Inbox needs the analysis: on takes that along, and that off takes it along. */
	function automate(input: HTMLInputElement, other: 'autoAnalyze' | 'autoReview') {
		const form = input.form!;
		const linked = form.elements.namedItem(other) as HTMLInputElement;
		if (input.checked === (other === 'autoAnalyze')) linked.checked = input.checked;
		form.requestSubmit();
	}
</script>

<button
	class="gear"
	popovertarget="database-settings"
	aria-label="Database settings"
	title="Database settings"
>
	<svg viewBox="0 0 24 24" aria-hidden="true">
		<path
			d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"
		/>
		<circle cx="12" cy="12" r="3" />
	</svg>
</button>

<div
	class="settings glass"
	id="database-settings"
	popover
	role="dialog"
	ontoggle={(e) => {
		if (e.newState === 'closed') confirming = false;
	}}
	aria-labelledby="database-settings-title"
>
	<h2 id="database-settings-title">Database settings</h2>
	<div class="switches">
		<form method="POST" action="?/mine" use:enhance={keep}>
			<label>
				<span>My Account</span>
				<input
					class="switch"
					type="checkbox"
					name="mine"
					checked={d.mine}
					onchange={(e) => e.currentTarget.form?.requestSubmit()}
				/>
			</label>
			<noscript><button>Save</button></noscript>
		</form>
		<form method="POST" action="?/autoSync" use:enhance={keep}>
			<label>
				<span>
					Sync every hour
					<span class="muted">
						{#if d.autoSync && data.nextSync}Next at {data.nextSync.toLocaleTimeString(undefined, {
								hour: 'numeric',
								minute: '2-digit'
							})}{:else}Keeps this database up to date{/if}
					</span>
				</span>
				<input
					class="switch"
					type="checkbox"
					name="autoSync"
					checked={d.autoSync}
					onchange={(e) => e.currentTarget.form?.requestSubmit()}
				/>
			</label>
			<noscript><button>Save</button></noscript>
		</form>
		{#if data.searchers.length > 0}
			<form id="automation" method="POST" action="?/automation" use:enhance={keep}>
				<label>
					<span>
						Analyse new games <span class="muted">Finds your accuracy and mistakes</span>
					</span>
					<input
						class="switch"
						type="checkbox"
						name="autoAnalyze"
						checked={d.autoAnalyze}
						onchange={(e) => automate(e.currentTarget, 'autoReview')}
					/>
				</label>
				<label>
					<span>
						Add to Inbox
						<span class="muted">Puts each new game on your to-do list to review</span>
					</span>
					<input
						class="switch"
						type="checkbox"
						name="autoReview"
						checked={d.autoReview}
						onchange={(e) => automate(e.currentTarget, 'autoAnalyze')}
					/>
				</label>
				<div class="engine">
					<span class="muted">Engine</span>
					<select
						name="engine"
						aria-label="Engine for new games"
						bind:value={engine}
						onchange={(e) =>
							(d.autoAnalyze || d.autoReview) && e.currentTarget.form?.requestSubmit()}
					>
						{#if d.analysisEngine && !data.searchers.some((e) => e.id === d.analysisEngine)}
							<option value={d.analysisEngine} disabled>
								{d.analysisEngine} (not installed)
							</option>
						{/if}
						{#each data.searchers as e (e.id)}<option value={e.id}>{e.name}</option>{/each}
					</select>
				</div>
				<noscript><button>Save</button></noscript>
			</form>
			<form class="all" method="POST" action="?/analyzeAll" use:enhance={keep}>
				<input type="hidden" name="engine" value={engine} />
				<span>
					Analyse all games
					<span class="muted">
						{toAnalyse === 0
							? 'No games left to analyse'
							: `${toAnalyse} game${toAnalyse === 1 ? '' : 's'} to analyse`}
					</span>
				</span>
				<button disabled={toAnalyse === 0} aria-label="Analyse all games">Analyse</button>
			</form>
		{:else}
			<p class="muted">
				<a href={resolve('/settings')}>Install an engine</a> to analyse new games.
			</p>
		{/if}
	</div>
	<div class="delete">
		{#if confirming}
			<form method="POST" action="?/delete" use:enhance={leaving}>
				<span>Delete {d.name}? Its games go too, unless another database has them.</span>
				<button class="danger">Delete</button>
				<button type="button" onclick={() => (confirming = false)}>Cancel</button>
			</form>
		{:else}
			<button class="danger" onclick={() => (confirming = true)}>Delete database</button>
		{/if}
	</div>
</div>

<style>
	.gear {
		anchor-name: --database-settings;
		display: grid;
		place-items: center;
		width: var(--tap);
		padding: 0;
	}
	.gear svg {
		width: 1.25rem;
		height: 1.25rem;
		fill: none;
		stroke: currentColor;
		stroke-width: 1.75;
		stroke-linecap: round;
		stroke-linejoin: round;
	}
	.settings {
		width: min(22rem, 100vw - 2 * var(--space-4));
		max-height: min(36rem, 100svh - 6rem);
		overflow-y: auto;
		padding: var(--space-4);
		font-size: var(--text-s);
	}
	/* Under the gear; in the middle of the window where a browser can't place it there. */
	@supports (position-area: bottom) {
		.settings {
			position-anchor: --database-settings;
			position-area: bottom span-left;
			position-try-fallbacks: flip-inline;
			inset: auto;
			margin: var(--space-2) 0;
		}
		/* On a phone it's as wide as the page. */
		@media (max-width: 640px) {
			.settings {
				position-area: bottom span-all;
				justify-self: center;
			}
		}
	}
	h2 {
		margin: 0 0 var(--space-3);
		font-size: var(--text-body);
		color: var(--fg);
	}
	.switches,
	.switches form:not(.all) {
		display: grid;
		gap: var(--space-3);
		font-size: var(--text-m);
	}
	.switches p {
		margin: 0;
	}
	.switches label,
	.all {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-3);
	}
	.switches label {
		cursor: pointer;
	}
	.switches label .muted,
	.all .muted {
		display: block;
		font-size: var(--text-xs);
	}
	.all {
		padding-top: var(--space-3);
	}
	.delete {
		display: flex;
		justify-content: flex-end;
		margin-top: var(--space-3);
		padding-top: var(--space-3);
	}
	.delete .danger {
		border-color: var(--danger);
		background: var(--danger);
		color: var(--bg-panel);
	}
	.delete .danger:hover {
		filter: brightness(1.08);
	}
	/* Cancel ends up where Delete database was, so a double click deletes nothing. */
	.delete form {
		display: flex;
		flex-wrap: wrap;
		justify-content: flex-end;
		gap: var(--space-2);
	}
	.delete span {
		flex: 1 0 100%;
		overflow-wrap: anywhere;
	}
	.engine {
		display: flex;
		align-items: center;
		gap: var(--space-2);
	}
	.engine select {
		flex: 1;
		min-width: 0;
	}
</style>
