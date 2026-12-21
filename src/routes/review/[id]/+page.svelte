<script lang="ts">
	import type { PageProps } from './$types';
	import Session from './Session.svelte';

	let { data }: PageProps = $props();
</script>

{#key data.review.id}<Session {data} />{/key}
