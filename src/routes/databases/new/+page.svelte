<script lang="ts">
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	const now = new Date();
	/** The month `offset` months from this one, as `YYYY-MM`. */
	const month = (offset: number) =>
		new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + offset, 1))
			.toISOString()
			.slice(0, 7);
	const thisMonth = month(0);

	let sourceId = $state('chesscom');
	const source = $derived(data.sources.find((s) => s.id === sourceId) ?? data.sources[0]);
	// Kept as typed, and as sent when the server sends the form back with an error.
	let username = $derived(form?.username ?? '');
	let name = $derived(form?.name ?? '');
	let since = $derived(form?.since ?? month(-2));
	let until = $derived(form?.until ?? thisMonth);
	// svelte-ignore state_referenced_locally
	let mine = $state(data.mine);
	let busy = $state(false);
	let analyse = $state(false);
	let review = $state(false);
</script>

<div>
	<p class="crumb"><a href={resolve('/databases')}>Databases</a> /</p>
	<h1>New database</h1>

	<form
		method="POST"
		use:enhance={() => {
			busy = true;
			return async ({ update }) => {
				await update({ reset: false });
				busy = false;
			};
		}}
	>
		<fieldset class="sources">
			<legend>Games from</legend>
			{#each data.sources as s (s.id)}
				<label class="source" class:chosen={sourceId === s.id}>
					<input type="radio" name="source" value={s.id} bind:group={sourceId} />
					<span class="source-name">{s.name}</span>
					<span class="muted">A player’s games, by username</span>
				</label>
			{/each}
		</fieldset>

		<div class="panel">
			<div class="names">
				<label class="field">
					<span>{source.name} username</span>
					<input name="username" bind:value={username} required autocomplete="off" />
				</label>
				<label class="field">
					<span>Name <span class="muted">(optional)</span></span>
					<input name="name" bind:value={name} placeholder="The username" />
				</label>
			</div>
			<fieldset class="classes">
				<legend>Time controls</legend>
				{#each source.timeClasses as c (c)}
					<label><input type="checkbox" name="timeClasses" value={c} checked /> {c}</label>
				{/each}
			</fieldset>
			<div class="months">
				<label>
					From <input type="month" name="since" bind:value={since} max={until} required />
				</label>
				<label>
					to <input
						type="month"
						name="until"
						bind:value={until}
						min={since}
						max={thisMonth}
						required
					/>
				</label>
			</div>
			<label class="check">
				<input type="checkbox" name="mine" bind:checked={mine} />
				These are my games <span class="muted">Home shows how they’re going</span>
			</label>
			<label class="check">
				<input type="checkbox" name="autoSync" checked />
				Sync every hour <span class="muted">fetches your new games</span>
			</label>
			{#if data.searchers.length > 0}
				<div class="analyse">
					<label class="check">
						<input type="checkbox" name="autoAnalyze" bind:checked={analyse} />
						Analyse newly synced games <span class="muted">for accuracy and mistakes</span>
					</label>
					{#if analyse || review}
						<select name="engine" aria-label="Engine for new games">
							{#each data.searchers as e (e.id)}<option value={e.id}>{e.name}</option>{/each}
						</select>
					{/if}
				</div>
				<label class="check">
					<input type="checkbox" name="autoReview" bind:checked={review} />
					Add newly synced games to Inbox <span class="muted">to review, once analysed</span>
				</label>
			{/if}
			<div>
				<button class="primary" disabled={busy}>{busy ? 'Checking…' : 'Create and import'}</button>
			</div>
		</div>
		{#if form?.error}<p class="error" role="alert">{form.error}</p>{/if}
	</form>
</div>

<style>
	.crumb {
		margin: 0 0 var(--space-1);
		font-size: var(--text-s);
		color: var(--fg-faint);
	}
	form {
		display: grid;
		gap: var(--space-4);
	}
	fieldset {
		border: none;
		margin: 0;
		padding: 0;
	}
	legend {
		font-size: var(--text-s);
		color: var(--fg-muted);
		margin-bottom: var(--space-2);
	}
	.sources {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(12rem, 1fr));
		gap: var(--space-3);
	}
	.source {
		display: grid;
		gap: var(--space-1);
		padding: var(--space-3) var(--space-4);
		border: 1px solid var(--border-strong);
		border-radius: var(--radius-m);
		background: var(--bg-panel);
		cursor: pointer;
		font-size: var(--text-s);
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
		outline: 1px solid var(--accent);
		outline-offset: 1px;
	}
	.source-name {
		font-weight: 600;
		font-size: var(--text-m);
	}
	.panel {
		display: grid;
		gap: var(--space-4);
		padding: var(--space-4);
		border: 1px solid var(--border);
		border-radius: var(--radius-l);
		background: var(--bg-panel);
	}
	.names {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(min(100%, 16rem), 1fr));
		gap: var(--space-4);
	}
	.field {
		display: grid;
		gap: var(--space-1);
		font-size: var(--text-s);
		color: var(--fg-muted);
	}
	.field input {
		color: var(--fg);
		font-size: var(--text-m);
	}
	.classes {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2) var(--space-4);
		font-size: var(--text-s);
	}
	.classes legend {
		width: 100%;
	}
	.classes label {
		text-transform: capitalize;
	}
	.check,
	.analyse select {
		font-size: var(--text-s);
	}
	.analyse {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		gap: var(--space-2) var(--space-3);
	}
	.months {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-3) var(--space-4);
		font-size: var(--text-s);
	}
</style>
