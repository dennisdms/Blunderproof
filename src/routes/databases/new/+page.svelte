<script lang="ts">
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import Back from '#lib/components/Back.svelte';
	import SourceIcon from '#lib/components/SourceIcon.svelte';
	import { leaveFor } from '#lib/trail.svelte.js';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	/** The source picked: there is always one, Chess.com to start with. */
	let sourceId = $state('chesscom');
	const source = $derived(data.sources.find((s) => s.id === sourceId));
	// Kept as typed, and as sent when the server sends the form back with an error.
	let username = $derived(form?.username ?? '');
	// svelte-ignore state_referenced_locally
	let mine = $state(data.mine);
	let busy = $state(false);
	// Your own new games are worth analysing and reviewing; someone else's just come in.
	let analyse = $derived(mine);
	/** Needs the analysis: turning it on turns that on, and that off turns it off. */
	let review = $derived(mine);
</script>

<div>
	<div class="head">
		<Back href={resolve('/databases')} label="Databases" />
		<h1>New database</h1>
	</div>

	<form
		method="POST"
		use:enhance={() => {
			busy = true;
			return async ({ result, update }) => {
				if (result.type === 'redirect') await leaveFor(result.location);
				else await update({ reset: false });
				busy = false;
			};
		}}
	>
		<fieldset class="sources">
			<legend class="sr-only">Where the games come from</legend>
			{#each data.sources as s (s.id)}
				<label class="source" class:chosen={sourceId === s.id}>
					<input type="radio" name="source" value={s.id} bind:group={sourceId} required />
					<SourceIcon source={s.id} size="3rem" />
					{s.name}
				</label>
			{/each}
		</fieldset>

		{#if source}
			<div class="card">
				<div class="account">
					<label class="field">
						<span>{source.name} username</span>
						<input
							name="username"
							bind:value={username}
							required
							autocomplete="off"
							autocapitalize="none"
							spellcheck="false"
						/>
					</label>
					<label class="mine">
						<input class="switch" type="checkbox" name="mine" bind:checked={mine} />
						My Account
					</label>
				</div>

				<div class="options">
					<label class="option">
						<input class="switch" type="checkbox" name="autoSync" checked />
						<span>
							Sync every hour
							<span class="muted">Keeps this database up to date</span>
						</span>
					</label>
					{#if data.searchers.length > 0}
						<div class="analysis">
							<label class="option">
								<input
									class="switch"
									type="checkbox"
									name="autoAnalyze"
									bind:checked={analyse}
									onchange={() => (review &&= analyse)}
								/>
								<span>
									Analyse new games
									<span class="muted">Finds your accuracy and mistakes</span>
								</span>
							</label>
							{#if analyse}
								<label class="engine">
									Engine
									<select name="engine" aria-label="Engine for new games">
										{#each data.searchers as e (e.id)}<option value={e.id}>{e.name}</option>{/each}
									</select>
								</label>
							{/if}
						</div>
						<label class="option">
							<input
								class="switch"
								type="checkbox"
								name="autoReview"
								bind:checked={review}
								onchange={() => (analyse ||= review)}
							/>
							<span>
								Add to Inbox
								<span class="muted">Puts each new game on your to-do list to review</span>
							</span>
						</label>
					{:else}
						<p class="muted">
							<a href={resolve('/settings')}>Install an engine</a> to analyse new games.
						</p>
					{/if}
				</div>

				{#if form?.error}<p class="error" role="alert">{form.error}</p>{/if}
				<div>
					<button class="primary" disabled={busy}>{busy ? 'Checking…' : 'Add database'}</button>
				</div>
			</div>
		{/if}
	</form>
</div>

<style>
	.head {
		display: flex;
		align-items: center;
		gap: var(--space-3);
		margin-bottom: var(--space-3);
	}
	h1 {
		margin: 0;
	}
	@media (max-width: 760px) {
		h1 {
			font-size: var(--text-l);
		}
	}
	form {
		display: grid;
		gap: var(--space-4);
	}
	.sources {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-3);
		margin: 0;
		padding: 0;
		border: none;
	}
	.source {
		position: relative;
		display: grid;
		justify-items: center;
		gap: var(--space-2);
		width: 9rem;
		padding: var(--space-4);
		border: 1px solid var(--border-strong);
		border-radius: var(--radius-l);
		background: var(--bg-panel);
		font-size: var(--text-m);
		font-weight: 600;
		cursor: pointer;
		transition:
			background var(--ease),
			border-color var(--ease);
	}
	.source:hover {
		background: var(--bg-raised);
	}
	.source.chosen {
		border-color: var(--accent);
		background: var(--accent-wash);
	}
	.source input {
		position: absolute;
		opacity: 0;
	}
	.source:has(input:focus-visible) {
		outline: 2px solid var(--accent);
		outline-offset: 2px;
	}
	.card {
		gap: var(--space-6);
	}
	.card p {
		margin: 0;
	}
	.account {
		display: flex;
		flex-wrap: wrap;
		align-items: end;
		gap: var(--space-3) var(--space-6);
	}
	.field {
		display: grid;
		flex: 0 1 24rem;
		gap: var(--space-1);
		font-size: var(--text-s);
		color: var(--fg-muted);
	}
	.field input {
		width: 100%;
		color: var(--fg);
		font-size: var(--text-m);
	}
	.mine {
		display: flex;
		align-items: center;
		gap: var(--space-3);
		min-height: var(--tap);
		font-size: var(--text-m);
		cursor: pointer;
	}
	.options {
		display: grid;
		gap: var(--space-4);
		font-size: var(--text-m);
	}
	.option {
		display: flex;
		align-items: start;
		gap: var(--space-3);
		width: fit-content;
		cursor: pointer;
	}
	.option .muted {
		display: block;
		font-size: var(--text-s);
	}
	.analysis {
		display: grid;
		gap: var(--space-2);
	}
	/* In line with the options' text, past their switches. */
	.engine {
		display: flex;
		align-items: center;
		gap: var(--space-3);
		margin-left: calc(2.75rem + var(--space-3));
		font-size: var(--text-s);
	}
</style>
