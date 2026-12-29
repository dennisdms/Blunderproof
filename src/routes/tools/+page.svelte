<script lang="ts">
	import { resolve } from '$app/paths';
	import MiniBoard from '#lib/components/MiniBoard.svelte';
</script>

<svelte:head><title>Tools · Blunderproof</title></svelte:head>

<div>
	<h1>Tools</h1>
	<ul>
		<li>
			<a href={resolve('/tools/analysis')}>
				<span class="picture">
					<MiniBoard fen="r1bqkbnr/pppp1ppp/2n5/1B2p3/4P3/5N2/PPPP1PPP/RNBQK2R" lastMove="f1b5" />
				</span>
				<span class="what">
					<span class="name">Analysis board</span>
					<span class="about">Try out moves, with an engine and opening names.</span>
				</span>
			</a>
		</li>
	</ul>
</div>

<style>
	ul {
		list-style: none;
		margin: var(--space-6) 0 0;
		padding: 0;
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(min(20rem, 100%), 1fr));
		gap: var(--space-4);
	}
	a {
		display: flex;
		align-items: center;
		gap: var(--space-4);
		height: 100%;
		padding: var(--space-4);
		border: 1px solid var(--border);
		border-radius: var(--radius-l);
		background: var(--bg-panel);
		color: var(--fg);
	}
	a:hover {
		text-decoration: none;
		border-color: var(--border-strong);
	}
	.picture {
		flex: none;
		width: 5.5rem;
	}
	.what {
		display: grid;
		gap: var(--space-1);
	}
	.name {
		font-weight: 600;
	}
	.about {
		font-size: var(--text-s);
		color: var(--fg-muted);
	}
</style>
