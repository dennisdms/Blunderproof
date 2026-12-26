<script lang="ts">
	import { tick } from 'svelte';
	import { enhance } from '$app/forms';

	/** Deletes a review with the page's `deleteReview` action, after asking, as its notes go too. */
	let { id, name }: { id: string; /** The review, for screen readers. */ name: string } = $props();

	let asking = $state(false);
	let form = $state<HTMLFormElement>();

	/** Asks, or stops asking, keeping the keyboard where the buttons are. */
	async function ask(open: boolean) {
		asking = open;
		await tick();
		form?.querySelector<HTMLElement>('[data-focus]')?.focus();
	}
</script>

<form method="POST" action="?/deleteReview" use:enhance bind:this={form} class:asking>
	<input type="hidden" name="id" value={id} />
	{#if asking}
		<span>Delete it and its notes?</span>
		<div>
			<button class="danger" aria-label="Delete {name} and its notes">Delete</button>
			<button type="button" onclick={() => ask(false)} data-focus>Keep</button>
		</div>
	{:else}
		<button
			type="button"
			class="danger"
			aria-label="Delete {name}"
			onclick={() => ask(true)}
			data-focus
		>
			Delete
		</button>
	{/if}
</form>

<style>
	form,
	div {
		display: flex;
		gap: var(--space-2);
	}
	form {
		flex-wrap: wrap;
		align-items: center;
		justify-content: flex-end;
		font-size: var(--text-s);
	}
	@media (max-width: 640px) {
		form {
			justify-content: flex-start;
		}
		span {
			flex-basis: 100%;
		}
	}
</style>
