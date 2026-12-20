<script lang="ts">
	import type { PageProps } from './$types';
	import Session from './Session.svelte';

	let { data }: PageProps = $props();
</script>

{#key data.game.id}<Session {data} />{/key}
