<script lang="ts">
	// A move in figurine notation: piece letters become book-style figurines (Nf3 → ♘f3).
	const figurines: Record<string, string> = { K: '♔', Q: '♕', R: '♖', B: '♗', N: '♘' };

	let { san }: { san: string } = $props();

	const parts = $derived(san.split(/([KQRBN])/).filter(Boolean));
</script>

<span class="san">
	{#each parts as part, i (i)}{#if figurines[part]}<span class="fig">
				{figurines[part]}
			</span>{:else}{part}{/if}{/each}
</span>
