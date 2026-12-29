<script lang="ts">
	import type { NoteKind } from '#lib/notes.js';

	/** Your own note is an outline; one written with the engine is filled, in the accent. */
	let { kind }: { kind: NoteKind } = $props();
</script>

<svg class="note-icon {kind}" viewBox="0 0 24 24" aria-hidden="true">
	<path d="M5 4h14v11l-5 5H5z" />
	<path class="lines" d="M19 15h-5v5M9 9h6M9 13h3" />
</svg>

<style>
	.note-icon {
		flex: none;
		width: 0.8125rem;
		height: 0.8125rem;
		vertical-align: -0.1em;
		fill: none;
		stroke: var(--fg-muted);
		stroke-width: 2;
		stroke-linecap: round;
		stroke-linejoin: round;
	}
	.engine {
		fill: var(--accent);
		stroke: var(--accent);
	}
	.engine .lines {
		stroke: var(--bg-panel);
	}
</style>
