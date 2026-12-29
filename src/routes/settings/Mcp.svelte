<script lang="ts">
	import { enhance } from '$app/forms';
	import { page } from '$app/state';
	import type { PageData } from './$types';

	/*
	 * Whether AI apps may use Blunderproof over MCP, how to connect one, and those connected.
	 */

	let { data }: { data: PageData } = $props();

	let confirming = $state<number>();
	let copied = $state<string>();

	const url = $derived(`${page.url.origin}/mcp`);
	const connect = $derived([
		{ label: 'URL', text: url },
		{
			label: 'Claude Code',
			text: `claude mcp add --scope user \\
  --transport http \\
  blunderproof ${url}`
		}
	]);

	async function copy(text: string) {
		await navigator.clipboard.writeText(text);
		copied = text;
		setTimeout(() => (copied = undefined), 2000);
	}
</script>

<section class="card" aria-labelledby="mcp">
	<form
		method="POST"
		action="?/mcp"
		use:enhance={() =>
			({ update }) =>
				update({ reset: false })}
	>
		<label>
			<h2 id="mcp">MCP</h2>
			<input
				class="switch"
				name="on"
				type="checkbox"
				checked={data.mcp.on}
				onchange={(e) => e.currentTarget.form?.requestSubmit()}
			/>
		</label>
		<noscript><button>Save</button></noscript>
	</form>

	{#if data.mcp.on}
		<dl>
			{#each connect as { label, text } (label)}
				<div>
					<dt class="muted">{label}</dt>
					<dd>
						<code>{text}</code>
						<button class="link" onclick={() => void copy(text)} aria-label="Copy {label}">
							{copied === text ? 'Copied' : 'Copy'}
						</button>
					</dd>
				</div>
			{/each}
		</dl>
		{#if data.mcp.apps.length}
			<ul>
				{#each data.mcp.apps as app (app.id)}
					<li>
						<div>
							<div class="name">{app.name}</div>
							<div class="muted">{app.used ? `Last used ${app.used}` : 'Not used yet'}</div>
						</div>
						<form method="POST" action="?/disconnect" class="act" use:enhance>
							<input type="hidden" name="id" value={app.id} />
							{#if confirming === app.id}
								<button class="danger">Disconnect {app.name}</button>
								<button type="button" onclick={() => (confirming = undefined)}>Keep it</button>
							{:else}
								<button type="button" class="danger" onclick={() => (confirming = app.id)}>
									Disconnect
								</button>
							{/if}
						</form>
					</li>
				{/each}
			</ul>
		{/if}
	{/if}
</section>

<style>
	.card {
		margin-top: var(--space-4);
		font-size: var(--text-s);
	}
	label {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-4);
		cursor: pointer;
	}
	h2 {
		margin: 0;
		font-size: var(--text-body);
		color: var(--fg);
	}
	/* One grid for both rows, so they line up. */
	dl {
		display: grid;
		grid-template-columns: max-content minmax(0, 1fr);
		align-items: baseline;
		gap: var(--space-2) var(--space-4);
		margin: var(--space-4) 0 0;
	}
	dl div {
		display: contents;
	}
	dd {
		display: flex;
		align-items: baseline;
		justify-content: space-between;
		gap: var(--space-4);
		min-width: 0;
		margin: 0;
		padding: var(--space-2) var(--space-3);
		border: 1px solid var(--border);
		border-radius: var(--radius);
		background: var(--bg-deep);
	}
	dd button {
		flex: none;
		/* Room for “Copied”, so the block keeps its width. */
		min-width: 2.75rem;
		text-align: right;
		font-size: var(--text-xs);
	}
	code {
		white-space: pre-wrap;
		overflow-wrap: anywhere;
		font-family: ui-monospace, Menlo, monospace;
		font-size: var(--text-xs);
	}
	/* On a phone, names go above their blocks. */
	@media (max-width: 640px) {
		dl {
			grid-template-columns: minmax(0, 1fr);
			gap: var(--space-1);
		}
		dd {
			margin-bottom: var(--space-2);
		}
	}
	ul {
		list-style: none;
		margin: var(--space-3) 0 0;
		padding: 0;
	}
	li {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-2) var(--space-4);
		padding: var(--space-2) 0;
	}
	.name {
		font-size: var(--text-m);
		font-weight: 600;
	}
	.act {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2);
		margin-left: auto;
	}
</style>
