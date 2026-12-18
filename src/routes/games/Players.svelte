<script lang="ts">
	import { invalidateAll } from '$app/navigation';

	/*
	 * The players whose games are imported from a site, with a form to add one. Importing fetches
	 * a month at a time, so the page shows how far along it is.
	 */

	interface Player {
		id: string;
		site: string;
		username: string;
		timeClasses: string[];
		syncedThrough: string | null;
	}

	interface Props {
		players: Player[];
		sites: { id: string; name: string; timeClasses: string[] }[];
		/** Your names, lowercased. */
		yours: string[];
	}

	let { players, sites, yours }: Props = $props();

	const now = new Date();
	/** The month `offset` months from this one, as `YYYY-MM`. */
	const month = (offset: number) =>
		new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + offset, 1))
			.toISOString()
			.slice(0, 7);
	const thisMonth = month(0);
	const formatMonth = (m: string) =>
		new Date(`${m}-01T00:00:00Z`).toLocaleDateString(undefined, {
			month: 'short',
			year: 'numeric',
			timeZone: 'UTC'
		});

	let siteId = $state('chesscom');
	const site = $derived(sites.find((s) => s.id === siteId) ?? sites[0]);
	const siteName = (id: string) => sites.find((s) => s.id === id)?.name ?? id;

	interface Progress {
		username: string;
		month?: string;
		done: number;
		total: number;
		imported: number;
		known: number;
	}
	let progress = $state<Progress>();
	let busy = $state(false);
	let error = $state<string>();
	let finished = $state<string>();

	async function call<T>(url: string, init?: RequestInit): Promise<T> {
		const res = await fetch(url, init);
		if (!res.ok) {
			const body = (await res.json().catch(() => ({}))) as { message?: string };
			throw new Error(body.message ?? `Something went wrong (${res.status}).`);
		}
		return (await res.json()) as T;
	}

	/** Runs `start` to get the months to fetch, then imports them one at a time. */
	async function run(username: string, start: () => Promise<{ id: string; months: string[] }>) {
		busy = true;
		error = finished = undefined;
		const p: Progress = { username, done: 0, total: 0, imported: 0, known: 0 };
		progress = p;
		try {
			const { id, months } = await start();
			p.total = months.length;
			for (const m of months) {
				p.month = m;
				progress = { ...p };
				const r = await call<{ imported: number; known: number }>(
					`/games/players/${id}/months/${m}`,
					{ method: 'POST' }
				);
				p.imported += r.imported;
				p.known += r.known;
				p.done++;
			}
			finished =
				months.length === 0
					? `No games for ${username} in those months.`
					: `Imported ${p.imported} new game${p.imported === 1 ? '' : 's'} for ${username}` +
						(p.known ? `; ${p.known} already here.` : '.');
		} catch (e) {
			error = (e as Error).message;
		} finally {
			progress = undefined;
			busy = false;
			await invalidateAll();
		}
	}

	let username = $state('');
	let me = $state(false);
	let timeClasses = $state<string[]>(['bullet', 'blitz', 'rapid', 'daily']);
	let since = $state(month(-2));
	let until = $state(thisMonth);

	function add(e: SubmitEvent) {
		e.preventDefault();
		const name = username.trim();
		void run(name, async () => {
			const r = await call<{ player: { id: string }; months: string[] }>('/games/players', {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ site: siteId, username: name, me, timeClasses, since, until })
			});
			username = '';
			me = false;
			return { id: r.player.id, months: r.months };
		});
	}

	const sync = (p: Player) =>
		run(p.username, async () => ({
			id: p.id,
			...(await call<{ months: string[] }>(`/games/players/${p.id}`, { method: 'POST' }))
		}));

	async function remove(p: Player) {
		await fetch(`/games/players/${p.id}`, { method: 'DELETE' });
		await invalidateAll();
	}
</script>

<section aria-labelledby="players">
	<h2 id="players">Players</h2>
	<div class="panel">
		{#if players.length > 0}
			<ul>
				{#each players as p (p.id)}
					<li>
						<span class="who">
							<span class="name">{p.username}</span>
							{#if yours.includes(p.username.toLowerCase())}<span class="tag">you</span>{/if}
							<span class="muted">{siteName(p.site)} · {p.timeClasses.join(', ')}</span>
						</span>
						<span class="muted synced">
							{p.syncedThrough ? `Through ${formatMonth(p.syncedThrough)}` : 'Not imported yet'}
						</span>
						<button onclick={() => sync(p)} disabled={busy} aria-label="Sync {p.username}">
							Sync
						</button>
						<button class="link" onclick={() => remove(p)} disabled={busy}>
							Remove<span class="visually-hidden"> {p.username}</span>
						</button>
					</li>
				{/each}
			</ul>
		{/if}

		<form onsubmit={add}>
			<div class="row">
				{#if sites.length > 1}
					<select bind:value={siteId} aria-label="Site">
						{#each sites as s (s.id)}<option value={s.id}>{s.name}</option>{/each}
					</select>
				{/if}
				<input
					bind:value={username}
					placeholder="{site.name} username"
					aria-label="{site.name} username"
					required
				/>
				<label><input type="checkbox" bind:checked={me} /> This is me</label>
			</div>
			<fieldset>
				<legend>Time controls</legend>
				{#each site.timeClasses as c (c)}
					<label><input type="checkbox" value={c} bind:group={timeClasses} /> {c}</label>
				{/each}
			</fieldset>
			<div class="row">
				<label>From <input type="month" bind:value={since} max={until} required /></label>
				<label>
					to <input type="month" bind:value={until} min={since} max={thisMonth} required />
				</label>
				<button class="primary" disabled={busy || timeClasses.length === 0}>Import games</button>
			</div>
		</form>
	</div>

	{#if progress}
		<p role="status">
			Importing {progress.username}{#if progress.month}: {formatMonth(progress.month)} ({progress.done +
					1} of {progress.total}){/if}{#if progress.imported}, {progress.imported} new so far{/if}…
		</p>
	{:else if finished}
		<p role="status">{finished}</p>
	{/if}
	{#if error}<p class="error" role="alert">{error}</p>{/if}
</section>

<style>
	section {
		max-width: 48rem;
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
		flex-wrap: wrap;
		align-items: baseline;
		gap: var(--space-2) var(--space-4);
		padding: var(--space-3) var(--space-4);
		border-bottom: 1px solid var(--border);
	}
	.who {
		flex: 1;
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		gap: var(--space-2);
	}
	.name {
		font-weight: 600;
	}
	.tag {
		font-family: var(--mono);
		font-size: var(--text-xs);
		color: var(--accent);
	}
	.muted {
		font-size: var(--text-s);
	}
	form {
		display: grid;
		gap: var(--space-3);
		padding: var(--space-4);
	}
	.row {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-3) var(--space-4);
	}
	.row > input {
		flex: 1 1 12rem;
	}
	label,
	fieldset {
		font-size: var(--text-s);
	}
	fieldset {
		border: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-4);
	}
	legend {
		float: left;
		color: var(--fg-muted);
		margin-right: var(--space-1);
	}
	fieldset label {
		text-transform: capitalize;
	}
	.visually-hidden {
		position: absolute;
		width: 1px;
		height: 1px;
		overflow: hidden;
		clip-path: inset(50%);
	}
</style>
