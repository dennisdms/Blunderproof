<script lang="ts">
	import { SYMBOLS } from '#lib/game-report.js';
	import type { MoveClass } from '#lib/review.js';

	/*
	 * Who was winning over the game: White's winning chances as a light area rising from the
	 * bottom, Black's the dark rest, the middle line even. Mistakes and blunders are dots on it, and only
	 * the one on the board has its sign: with one on each, they'd hide the graph. Clicking or
	 * dragging goes to that move, if there's a board to show it; hovering says what the engine
	 * thought there.
	 */

	interface Mark {
		/** The position after the move, as a ply count. */
		ply: number;
		id: MoveClass;
		label: string;
	}

	interface Props {
		/** White's winning chances at each position from the start; undefined where not known yet. */
		wins: (number | undefined)[];
		/** How each position's eval is shown, e.g. "+0.35". */
		labels: (string | undefined)[];
		/** The moves, as SAN, for the tooltip. */
		sans: string[];
		marks: Mark[];
		/** The position on the board, as a ply count; undefined while off the game's moves. */
		current: number | undefined;
		/** Without it, the graph is only to look at. */
		onselect?: (ply: number) => void;
	}

	let { wins, labels, sans, marks, current, onselect }: Props = $props();

	const W = 1000;
	const H = 100;
	const last = $derived(Math.max(1, wins.length - 1));
	const x = (ply: number) => (ply / last) * W;
	const y = (win: number) => H - (win / 100) * H;

	// The known stretch from the start, as an area down to the bottom.
	const known = $derived.by(() => {
		const n = wins.findIndex((w) => w === undefined);
		return n === -1 ? wins.length : n;
	});
	const area = $derived.by(() => {
		if (known < 2) return '';
		const points = wins.slice(0, known).map((w, i) => `${x(i)},${y(w!)}`);
		return `M0,${H} L${points.join(' L')} L${x(known - 1)},${H} Z`;
	});

	// Inaccuracies are too many and too small for a dot: they show on the board or on hover only.
	const dots = $derived(
		marks.filter((m) => m.id !== 'inaccuracy' && m.ply !== current && wins[m.ply] !== undefined)
	);
	const here = $derived(marks.find((m) => m.ply === current && wins[m.ply] !== undefined));

	let svg: SVGSVGElement | undefined = $state();
	let hover = $state<number>();

	function plyAt(e: PointerEvent) {
		const rect = svg!.getBoundingClientRect();
		const f = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
		return Math.round(f * last);
	}
	function down(e: PointerEvent) {
		if (!onselect) return;
		svg?.setPointerCapture(e.pointerId);
		onselect(plyAt(e));
	}
	function move(e: PointerEvent) {
		hover = plyAt(e);
		if (e.buttons === 1) onselect?.(hover);
	}

	const moveName = (ply: number) =>
		ply === 0
			? 'Start'
			: `${Math.ceil(ply / 2)}${ply % 2 === 1 ? '.' : '…'} ${sans[ply - 1] ?? ''}`;
	const pct = (ply: number) => `${(ply / last) * 100}%`;
</script>

<div class="graph">
	<svg
		bind:this={svg}
		viewBox="0 0 {W} {H}"
		preserveAspectRatio="none"
		class:selectable={onselect}
		role={onselect ? 'slider' : 'img'}
		tabindex="-1"
		aria-label="Evaluation graph"
		aria-valuemin={onselect && 0}
		aria-valuemax={onselect && last}
		aria-valuenow={onselect && (current ?? 0)}
		aria-valuetext={current === undefined ? undefined : moveName(current)}
		onpointerdown={down}
		onpointermove={move}
		onpointerleave={() => (hover = undefined)}
	>
		<rect class="black" width={W} height={H} />
		<path class="white" d={area} />
		<line class="even" x1="0" x2={W} y1={H / 2} y2={H / 2} />
		{#if current !== undefined}
			<line class="current" x1={x(current)} x2={x(current)} y1="0" y2={H} />
		{/if}
		{#if hover !== undefined}
			<line class="hover" x1={x(hover)} x2={x(hover)} y1="0" y2={H} />
		{/if}
	</svg>
	{#each dots as m (m.ply)}
		<span class="dot {m.id}" style:left={pct(m.ply)} style:top="{100 - wins[m.ply]!}%"></span>
	{/each}
	{#if here}
		<span
			class="badge class-icon {here.id}"
			style:left={pct(here.ply)}
			style:top="{100 - wins[here.ply]!}%"
		>
			{SYMBOLS[here.id]}
		</span>
	{/if}
	{#if hover !== undefined}
		<div class="tip" style:left={pct(hover)} class:right={hover > last / 2}>
			<span>{moveName(hover)}</span>
			<span class="value">{labels[hover] ?? '…'}</span>
			{#each marks.filter((m) => m.ply === hover) as m (m.ply)}<span>
					<span class="class-icon {m.id}">{SYMBOLS[m.id]}</span>
					{m.label}
				</span>{/each}
		</div>
	{/if}
</div>

<style>
	.graph {
		position: relative;
		isolation: isolate;
		height: 5.5rem;
		border-radius: var(--radius);
		overflow: visible;
	}
	svg {
		display: block;
		width: 100%;
		height: 100%;
		border-radius: var(--radius);
	}
	svg.selectable {
		cursor: pointer;
		touch-action: none;
	}
	.black {
		fill: var(--eval-black);
	}
	.white {
		fill: var(--eval-white);
	}
	.even {
		stroke: var(--fg-faint);
		stroke-width: 1;
		stroke-dasharray: 4 4;
		vector-effect: non-scaling-stroke;
		opacity: 0.6;
	}
	.current {
		stroke: var(--accent);
		stroke-width: 2;
		vector-effect: non-scaling-stroke;
	}
	.hover {
		stroke: var(--fg-muted);
		stroke-width: 1;
		vector-effect: non-scaling-stroke;
	}
	.dot,
	.badge {
		position: absolute;
		translate: -50% -50%;
		/* A ring in the panel's color keeps them apart from the area under them. */
		box-shadow: 0 0 0 1.5px var(--bg-panel);
		pointer-events: none;
	}
	.dot {
		width: 7px;
		height: 7px;
		border-radius: 50%;
		background: var(--inaccuracy);
	}
	.dot.blunder {
		width: 9px;
		height: 9px;
		background: var(--blunder);
		/* Over the mistakes around it. */
		z-index: 1;
	}
	.badge {
		z-index: 1;
	}
	.tip {
		position: absolute;
		bottom: calc(100% + 4px);
		display: flex;
		gap: var(--space-2);
		white-space: nowrap;
		padding: 2px var(--space-2);
		font-size: var(--text-xs);
		background: var(--bg-raised);
		border: 1px solid var(--border-strong);
		border-radius: var(--radius);
		pointer-events: none;
		z-index: 2;
	}
	/* Past the middle the tip hangs left of the pointer, so it stays inside the graph. */
	.tip.right {
		transform: translateX(-100%);
	}
	.value {
		color: var(--fg-muted);
	}
</style>
