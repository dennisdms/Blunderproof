<script lang="ts">
	import DeckEditor from './DeckEditor.svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
</script>

{#if data.deck && data.stats}
	<!-- Each deck starts afresh: its first position, nothing being renamed or deleted. -->
	{#key data.deck.id}
		<DeckEditor deck={data.deck} stats={data.stats} at={data.at} engines={data.engines} {form} />
	{/key}
{/if}
