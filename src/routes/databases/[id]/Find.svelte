<script lang="ts">
	import { RESULTS } from '#lib/game-filter.js';
	import type { PageData } from './$types';

	/** Finds games or reviews in the list under it, by who you played and how it went: one bar. */
	interface Props {
		list: 'games' | 'reviews';
		/** What the list is narrowed to now. */
		found: PageData['found'];
		/** The time control the page keeps to. */
		time?: string;
		onsubmit?: () => void;
	}
	let { list, found, time, onsubmit }: Props = $props();

	const result = $derived(found.result ?? '');
	const what = $derived(list === 'reviews' ? 'Search opponents and notes' : 'Search opponents');
</script>

<form
	method="GET"
	role="search"
	aria-label={list === 'reviews' ? 'Find a review' : 'Find a game'}
	data-sveltekit-reset="false"
	data-sveltekit-replacestate
	{onsubmit}
>
	{#if list === 'reviews'}<input type="hidden" name="list" value="reviews" />{/if}
	{#if time}<input type="hidden" name="time" value={time} />{/if}
	<label class="text">
		<svg viewBox="0 0 24 24" aria-hidden="true">
			<circle cx="11" cy="11" r="6.5" /><path d="M16 16l4.5 4.5" />
		</svg>
		<input
			type="search"
			name="q"
			aria-label={what}
			placeholder={list === 'reviews' ? 'Opponent or note' : 'Opponent'}
			value={found.text ?? ''}
		/>
	</label>
	<label class="result" class:set={result}>
		<select
			name="result"
			aria-label="Result"
			value={result}
			onchange={(e) => e.currentTarget.form?.requestSubmit()}
		>
			<option value="">Any result</option>
			{#each Object.entries(RESULTS) as [r, name] (r)}<option value={r}>{name}</option>{/each}
		</select>
		<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 10l5 5 5-5" /></svg>
	</label>
</form>

<style>
	form {
		display: flex;
		align-items: center;
		margin-bottom: var(--space-3);
		border: 1px solid var(--border);
		border-radius: var(--radius-l);
		background: var(--bg-panel);
		transition: border-color var(--ease);
	}
	form:focus-within {
		border-color: var(--accent);
	}
	label {
		position: relative;
		display: flex;
		align-items: center;
	}
	.text {
		flex: 1;
		min-width: 0;
	}
	/* The bar is the field: what's in it has no box of its own. */
	form :is(input[type='search'][name='q'], select) {
		appearance: none;
		border: none;
		background: none;
	}
	.text input[type='search'][name='q'] {
		width: 100%;
		min-width: 0;
		padding-left: 2.5rem;
		text-overflow: ellipsis;
	}
	.text input::placeholder {
		color: var(--fg-faint);
	}
	.result {
		flex: none;
		color: var(--fg-muted);
	}
	.result.set {
		color: var(--accent);
	}
	.result::before {
		content: '';
		width: 1px;
		height: 1.25rem;
		background: var(--border-strong);
	}
	.result select {
		padding-right: 2.25rem;
	}
	.result option {
		background: var(--bg-raised);
		color: var(--fg);
	}
	svg {
		position: absolute;
		width: 1.125rem;
		height: 1.125rem;
		fill: none;
		stroke: currentColor;
		stroke-width: 2;
		stroke-linecap: round;
		stroke-linejoin: round;
		pointer-events: none;
	}
	.text svg {
		left: var(--space-3);
		color: var(--fg-faint);
	}
	.result svg {
		right: var(--space-3);
	}
</style>
