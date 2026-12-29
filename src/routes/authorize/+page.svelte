<script lang="ts">
	import { resolve } from '$app/paths';
	import type { PageProps } from './$types';

	/*
	 * Where an app sends you to let it use Blunderproof over MCP.
	 */

	let { data }: PageProps = $props();
	const title = $derived(data.app ? `Connect ${data.app}` : 'Connect an app');
</script>

<svelte:head><title>{title} · Blunderproof</title></svelte:head>

<div class="center">
	<section class="card">
		{#if !data.on}
			<h1>MCP is off</h1>
			<p>Turn it on in Settings, then connect {data.app ?? 'the app'} again.</p>
			<div class="actions">
				<a class="button primary" href={resolve('/settings')}>Open Settings</a>
			</div>
		{:else if !data.app}
			<h1>Can’t connect</h1>
			<p role="alert">
				The app’s request is incomplete or has expired. Go back to the app and connect again.
			</p>
		{:else}
			<h1>Connect {data.app}?</h1>
			<p>It will be able to:</p>
			<ul>
				<li>Read and change your decks, games and reviews</li>
				<li>Run analyses, and install or remove engines</li>
				<li>Delete any of these</li>
			</ul>
			<p class="muted">You can disconnect it at any time under MCP in Settings.</p>
			<!-- A plain form: it leads back to the app, off this site. -->
			<form method="POST" class="actions">
				<button name="decision" value="cancel">Cancel</button>
				<button class="primary" name="decision" value="connect">Connect</button>
			</form>
		{/if}
	</section>
</div>

<style>
	.center {
		display: grid;
		place-items: center;
		min-height: 70svh;
	}
	.card {
		width: min(100%, 27rem);
		padding: var(--space-6);
		font-size: var(--text-m);
	}
	h1 {
		margin-bottom: var(--space-3);
		font-size: var(--text-l);
	}
	p {
		margin: 0;
	}
	ul {
		margin: var(--space-2) 0 var(--space-4);
		padding-left: var(--space-6);
	}
	.muted {
		font-size: var(--text-s);
	}
	.actions {
		display: flex;
		justify-content: flex-end;
		gap: var(--space-2);
		margin-top: var(--space-6);
	}
</style>
