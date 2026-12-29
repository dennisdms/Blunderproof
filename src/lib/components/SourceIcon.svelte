<script lang="ts">
	/** Where games come from, as a picture: a green pawn for Chess.com. */
	interface Props {
		source: string;
		/** Its width and height. */
		size: string;
		/** What it says, unless there's text beside it that does. */
		label?: string;
	}

	let { source, size, label }: Props = $props();
</script>

{#if source === 'chesscom'}
	<svg
		viewBox="0 0 24 24"
		style:width={size}
		style:height={size}
		role={label ? 'img' : undefined}
		aria-label={label}
		aria-hidden={label ? undefined : 'true'}
	>
		{#if label}<title>{label}</title>{/if}
		<path
			d="M12 2a4.6 4.6 0 0 0-2.9 8.2L7 11.6V13h2.8c-.2 2.7-1.3 4.4-3.5 5.9-.8.6-1.3 1.4-1.3 2.300V22h14v-.8c0-.9-.5-1.7-1.3-2.3-2.2-1.5-3.3-3.2-3.5-5.900H17v-1.400l-2.1-1.400A4.6 4.6 0 0 0 12 2Z"
		/>
	</svg>
{/if}

<style>
	svg {
		display: block;
		flex: none;
		/* Chess.com's green. */
		fill: #81b64c;
	}
</style>
