<script lang="ts">
	import { enhance } from '$app/forms';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	const siteName = (id: string) => data.sites.find((s) => s.id === id)?.name ?? id;
</script>

<div class="page">
	<h1>Settings</h1>

	<section aria-labelledby="accounts">
		<h2 id="accounts">Your accounts</h2>
		<p class="muted">
			The names you play under. Games where one of them played are yours: they’re listed under
			“Mine” and seen from your side.
		</p>
		<div class="panel">
			{#if data.accounts.length > 0}
				<ul>
					{#each data.accounts as a (a.id)}
						<li>
							<span class="site">{siteName(a.site)}</span>
							<span class="name">{a.name}</span>
							<form method="POST" action="?/remove" use:enhance>
								<input type="hidden" name="id" value={a.id} />
								<button class="link" aria-label="Remove {a.name}">Remove</button>
							</form>
						</li>
					{/each}
				</ul>
			{/if}
			<form class="add" method="POST" action="?/add" use:enhance>
				<select name="site" aria-label="Site">
					{#each data.sites as s (s.id)}<option value={s.id}>{s.name}</option>{/each}
				</select>
				<input name="name" placeholder="Username" aria-label="Username" required />
				<button>Add account</button>
			</form>
		</div>
		{#if form?.error}<p class="error" role="alert">{form.error}</p>{/if}
	</section>
</div>

<style>
	.page {
		max-width: 40rem;
	}
	h2 {
		margin-top: 0;
	}
	.panel {
		border: 1px solid var(--border);
		border-radius: var(--radius);
		background: var(--bg-panel);
	}
	ul {
		list-style: none;
		margin: 0;
		padding: 0;
	}
	li {
		display: flex;
		align-items: baseline;
		gap: var(--space-4);
		padding: var(--space-3) var(--space-4);
		border-bottom: 1px solid var(--border);
	}
	.site {
		width: 9rem;
		color: var(--fg-muted);
		font-size: var(--text-s);
	}
	.name {
		flex: 1;
		font-weight: 600;
	}
	.add {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2);
		padding: var(--space-4);
	}
	.add input {
		flex: 1 1 10rem;
	}
</style>
