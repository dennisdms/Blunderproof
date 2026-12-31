<script lang="ts">
	import type { Chess } from 'chessops/chess';
	import type { Color, Move } from 'chessops/types';
	import { onMount, type Snippet } from 'svelte';
	import { Analysis } from '#lib/analysis.svelte.js';
	import { markOf, type Mark } from '#lib/game-report.js';
	import { verdict, type PositionEval } from '#lib/review.js';
	import type { Shape } from '#lib/shapes.js';
	import type { NoteKind } from '#lib/notes.js';
	import type { EngineRef, StudyTab, Tab } from '#lib/study.js';
	import { between, commonPrefix } from '#lib/lines.js';
	import { nodeAt, positionAt, sansAt, type Path, type Tree } from '#lib/tree.js';
	import { engineUci, formatScore, likelySans, pvSans, winPercent } from '#lib/uci.js';
	import { makeFen } from 'chessops/fen';
	import AnalysisTab from './AnalysisTab.svelte';
	import BestLine from './BestLine.svelte';
	import Board, { MOST_STEPS } from './Board.svelte';
	import EvalBar from './EvalBar.svelte';
	import MoveTree from './MoveTree.svelte';
	import San from './San.svelte';

	/*
	 * The board and the panel beside it, for every page with a board to play or step through: a page
	 * picks the tabs and fills the slots, and leaves the layout to this. Laid out like a chess site's
	 * game view: the board as tall as the window allows, a bar above and below it, and a panel as tall
	 * as the board with the page's tabs and actions, and at its bottom the buttons to step through the
	 * moves, which a phone has under the board. Given engines, an eval bar sits beside the board, or
	 * under it on a phone, with the best line.
	 */

	interface Props {
		tree: Tree;
		/** The position on the board. */
		path: Path;
		onselect: (path: Path) => void;
		/** The deck's color: the board is seen from this side. */
		color: Color;
		/** The panel's tabs, in order. */
		tabs: StudyTab[];
		/** The open tab. */
		tab?: Tab;
		/** Limits the moves listed, e.g. to those already played while practicing. */
		visible?: (path: Path) => boolean;
		/** The line Forward follows while the board is on part of it, e.g. the moves played so far. */
		follow?: Path;
		/** Shown in the move list while it's empty. */
		empty?: string;
		onmove?: (move: Move) => void;
		hint?: Move;
		/** A move to sketch on the board, e.g. the one under the pointer in the page's own tab. */
		sketch?: Move;
		shapes?: Shape[];
		onshapes?: (shapes: Shape[]) => void;
		/** The bar above the board: what's being studied. */
		top?: Snippet;
		/** A line over the panel, level with the bar above the board, e.g. the opening. */
		heading?: Snippet;
		/** The bar below the board: whose move it is and the like. */
		caption?: Snippet;
		/** The right end of the bar below the board. */
		corner?: Snippet;
		/** The kinds of note a move has, or the whole game (`[]`), for the move list to show. */
		noted?: (path: Path) => NoteKind[];
		/** What the page asks or offers, under the tabs. */
		actions?: Snippet;
		/** Under the moves, or the open tab, e.g. for notes; its top edge drags to resize it. */
		widget?: Snippet;
		/** Whether there's nothing in the widget: it's then one line, until it's written in. */
		widgetEmpty?: boolean;
		/** The bar at the bottom of the panel, over the steps, e.g. for a question. */
		footer?: Snippet;
		/** The page's own buttons, at the right end of the tabs' row. */
		toolbar?: Snippet;
		/** Each player's bar, over and under the board. It takes the place of `caption`. */
		player?: Snippet<[Color]>;
		/** The engines you added, for the Analysis tab and the eval bar. */
		engines?: EngineRef[];
		/** The engine picked in the Analysis tab, remembered in this browser. */
		engineId?: string;
		/** The engine to start with until one is picked; without, the first. */
		defaultEngine?: string;
		/** Whether analysis is on: the Analysis tab's switch, remembered in this browser. */
		analysisOn?: boolean;
		/** Whether the switch is remembered; without, analysis starts off, e.g. to not spoil a game. */
		rememberAnalysis?: boolean;
		/** An eval to show in the eval bar while analysis is on, until the live engine has one. */
		evaluation?: { win: number; label: string };
		/** A move's mark, for the move list and, with analysis on, the board. */
		mark?: (path: Path) => Mark | undefined;
		/** How long a move took, in seconds, for the move list. */
		spent?: (path: Path) => number | undefined;
		/** `follow` is a game: moves off it are side lines, and the steps have a way back to it. */
		game?: boolean;
	}

	let {
		tree,
		path,
		onselect,
		color,
		tabs,
		tab = $bindable('moves'),
		visible = () => true,
		follow,
		empty,
		onmove,
		hint,
		sketch,
		shapes,
		onshapes,
		top: topBar,
		heading,
		caption,
		corner,
		noted,
		actions,
		widget,
		widgetEmpty = false,
		footer,
		toolbar,
		player,
		engines,
		engineId = $bindable(),
		defaultEngine,
		analysisOn = $bindable(false),
		rememberAnalysis = true,
		evaluation: stored,
		mark,
		spent,
		game = false
	}: Props = $props();

	const GAP = 24;
	/** The eval bar and the space between it and the board. */
	const EVAL = 48;
	/** The bars above and below the board, and the room left below the page. */
	const BAR = 48;
	const PLAYER = 44;
	/** The steps where they're under the board, with the space around them. */
	const STEPS = 68;
	/** The bar above can grow past `BAR` to fit what a page puts there; the board makes room. */
	let aboveHeight = $state(BAR);
	const BELOW = 16;
	/** The bar below the board, if the page puts anything there. */
	const below = $derived(player ? PLAYER : caption || corner ? BAR : 0);
	const PANEL_MIN = 300;
	const STACKED = 760;
	/** A window this short, e.g. a phone on its side, has no room in the panel for the steps. */
	const SHORT = 480;

	let study: HTMLElement | undefined = $state();
	let list: HTMLElement | undefined = $state();
	let vw = $state(0);
	let vh = $state(0);
	/** Where the study starts on the page, to fit it in the window below what's above it. */
	let top = $state(0);
	/** The width there is for it: what's left beside the sidebar and any list. */
	let room = $state(0);

	$effect(() => {
		if (!study) return;
		const el = study;
		const parent = el.parentElement!;
		const measure = () => {
			top = el.getBoundingClientRect().top + window.scrollY;
			const { paddingLeft, paddingRight } = getComputedStyle(parent);
			room = parent.clientWidth - parseFloat(paddingLeft) - parseFloat(paddingRight);
		};
		measure();
		const observer = new ResizeObserver(measure);
		observer.observe(document.body);
		observer.observe(parent);
		return () => observer.disconnect();
	});

	const stacked = $derived(vw > 0 && vw < STACKED);
	const stepsUnder = $derived(stacked || (vh > 0 && vh <= SHORT));
	const evalWidth = $derived((engines?.length || stored) && !stacked ? EVAL : 0);
	const crisp = (px: number) => Math.floor(px / 8) * 8;
	const board = $derived.by(() => {
		// On a phone the board spans the screen but for a narrow margin, all of it in view.
		if (stacked) return crisp(Math.min(room - 16, Math.max(256, vh - top - aboveHeight - 8)));
		const tall = vh - top - Math.max(BAR, aboveHeight) - below - (stepsUnder ? STEPS : 0) - BELOW;
		const wide = room - evalWidth - GAP - PANEL_MIN;
		return crisp(Math.max(256, Math.min(tall, wide)));
	});
	/** The panel takes all the board leaves. */
	const panel = $derived(Math.max(PANEL_MIN, room - evalWidth - GAP - board));
	const width = $derived(evalWidth + board + GAP + panel);
	const size = $derived(
		room <= 0
			? undefined
			: stacked
				? `--board-size: ${board}px`
				: `--board-size: ${board}px; --panel: ${panel}px; --below: ${below}px; width: ${width}px`
	);

	// The widget under the open tab: as tall as it's dragged to, leaving room for the tab.
	const WIDGET_MIN = 64;
	const WIDGET_LINE = 48;
	const BODY_MIN = 120;
	let widgetEl: HTMLElement | undefined = $state();
	let widgetHeight = $state(184);
	/** How tall the tab and the widget show, and so how tall the widget could be. */
	let bodyShown = $state(0);
	let widgetShown = $state(0);
	const widgetMost = $derived(Math.max(WIDGET_MIN, bodyShown + widgetShown - BODY_MIN));
	/** Whether it's being written in, or resized. */
	let writing = $state(false);
	const collapsed = $derived(widgetEmpty && !writing);
	function leave() {
		// Not at once: what was clicked to leave it would move from under the pointer.
		setTimeout(() => (writing = Boolean(document.activeElement?.closest('.grip, .widget'))), 250);
	}
	let grabbed: { y: number; height: number } | undefined;
	function resizeWidget(height: number) {
		widgetHeight = Math.round(Math.max(WIDGET_MIN, Math.min(widgetMost, height)));
	}
	function grab(e: PointerEvent) {
		// From how tall it shows: a short window may leave it less than it was given.
		grabbed = { y: e.clientY, height: widgetEl!.offsetHeight };
		(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
	}
	function drag(e: PointerEvent) {
		if (grabbed) resizeWidget(grabbed.height + grabbed.y - e.clientY);
	}
	function release() {
		if (!grabbed) return;
		grabbed = undefined;
		remember('widget', String(widgetHeight));
	}
	function nudge(e: KeyboardEvent) {
		if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
		// Not a step through the moves.
		e.preventDefault();
		e.stopPropagation();
		resizeWidget(widgetEl!.offsetHeight + (e.key === 'ArrowUp' ? 16 : -16));
		remember('widget', String(widgetHeight));
	}

	const position = $derived(positionAt(tree, path));
	const isPrefix = (a: Path, b: Path) => a.length < b.length && a.every((v, i) => v === b[i]);

	const nextOf = (p: Path): Path | undefined => {
		if (follow && isPrefix(p, follow)) return follow.slice(0, p.length + 1);
		const i = nodeAt(tree, p).children.findIndex((_, i) => visible([...p, i]));
		return i === -1 ? undefined : [...p, i];
	};
	const next = $derived(nextOf(path));

	let boardView:
		{ glideThrough: (positions: { pos: Chess; lastMove?: Move }[]) => void } | undefined = $state();
	/** Goes to a position, with the board quickly playing the moves on the way there. */
	function go(to: Path) {
		boardView?.glideThrough(between(path, to, MOST_STEPS - 1).map((p) => positionAt(tree, p)));
		onselect(to);
	}

	/** In a side line of a game: the move of the game it left from, and its name. */
	const left = $derived.by(() => {
		if (!game || !follow) return undefined;
		const at = commonPrefix(path, follow);
		if (at.length === path.length) return undefined;
		const n = at.length;
		const name = n
			? `${Math.ceil(n / 2)}${n % 2 === 1 ? '.' : '…'} ${sansAt(tree, at)[n - 1]}`
			: 'Start';
		return { path: at, name };
	});
	const comeBack = () => left && go(left.path);
	function play(move: Move) {
		// The board leaves the focus where it was. In a note, the keys would then still go there.
		if (game && document.activeElement instanceof HTMLTextAreaElement)
			document.activeElement.blur();
		onmove?.(move);
	}

	const first = () => path.length > 0 && go([]);
	const back = () => path.length > 0 && go(path.slice(0, -1));
	const forward = () => next && go(next);
	function last() {
		let p = path;
		// A game ends with its last move, not with what was tried after it.
		const over = (p: Path) => game && !left && p.length === follow?.length;
		for (let n = nextOf(p); n && !over(p); n = nextOf(p)) p = n;
		if (p !== path) go(p);
	}

	// Keep the selected move in view as the list scrolls. Only the list: scrollIntoView would also
	// scroll the page, which on a phone moves the board away after every move.
	$effect(() => {
		void path;
		void tab;
		const move = list?.querySelector('.move.current');
		const box = list?.closest('.body');
		if (!move || !box) return;
		const m = move.getBoundingClientRect();
		const b = box.getBoundingClientRect();
		if (m.top < b.top) box.scrollTop += m.top - b.top;
		else if (m.bottom > b.bottom) box.scrollTop += m.bottom - b.bottom;
	});

	function onkeydown(e: KeyboardEvent) {
		const target = e.target as HTMLElement | null;
		if (target?.closest('input, textarea, select, [contenteditable]')) return;
		if (e.metaKey || e.ctrlKey || e.altKey) return;
		if (e.key === 'ArrowLeft') back();
		else if (e.key === 'ArrowRight') forward();
		else if (e.key === 'Home' || e.key === 'ArrowUp') first();
		else if (e.key === 'End' || e.key === 'ArrowDown') last();
		// With a menu open, Escape closes that.
		else if (e.key === 'Escape' && left && !document.querySelector(':popover-open')) comeBack();
		else return;
		e.preventDefault();
	}

	// A phone shows one tab under the board, and the notes are what's worth seeing there.
	onMount(() => {
		if (window.innerWidth < STACKED && tabs.some((t) => t.id === 'notes')) tab = 'notes';
	});

	/** What the page puts in the open tab. */
	const content = $derived(tabs.find((t) => t.id === tab)?.content);

	// The engine: on or off, which one, and Maia's rating, remembered in this browser.
	let chosenRating = $state<number>();
	$effect(() => {
		try {
			if (rememberAnalysis) analysisOn = localStorage.getItem('analysis') === 'on';
			engineId = localStorage.getItem('engine') ?? undefined;
			chosenRating = Number(localStorage.getItem('rating')) || undefined;
			widgetHeight = Number(localStorage.getItem('widget')) || 184;
		} catch {
			// Storage can be blocked; analysis then starts off.
		}
	});
	function remember(key: string, value: string) {
		try {
			localStorage.setItem(key, value);
		} catch {
			// Not remembered, which is fine.
		}
	}
	const engine = $derived(
		engines?.find((e) => e.id === engineId) ??
			engines?.find((e) => e.id === defaultEngine) ??
			engines?.[0]
	);
	const ratings = $derived(engine?.ratings ?? []);
	/** The rating chosen, or the middle one. */
	const rating = $derived(
		chosenRating && ratings.includes(chosenRating)
			? chosenRating
			: ratings[Math.floor(ratings.length / 2)]
	);

	/** Hidden, e.g. behind the list of decks on a phone, it has no width. */
	const hidden = $derived(room <= 0);
	let analysis = $state<Analysis>();
	$effect(() => {
		if (!analysisOn || !engine || hidden) return;
		const a = new Analysis(engine, rating);
		analysis = a;
		return () => {
			a.dispose();
			analysis = undefined;
		};
	});
	const outcome = $derived(position.pos.isEnd() ? position.pos.outcome() : undefined);
	$effect(() => {
		if (analysis?.status === 'ready' && !outcome) {
			analysis.analyse(makeFen(position.pos.toSetup()), position.pos.turn);
		}
	});
	// The analysis line under the pointer, sketched on the board. It belongs to the position it was
	// shown in, so moving on or closing the tab clears it even without the pointer leaving the line.
	let hovered = $state<{ pos: typeof position.pos; moves: Move[] }>();
	const preview = $derived(
		hovered?.pos === position.pos && tab === 'analysis' && analysisOn
			? hovered.moves
			: sketch && [sketch]
	);
	const best = $derived(analysis?.lines[0]?.score);
	const live = $derived(Boolean(analysis && engine?.kind === 'search'));
	const showEval = $derived(analysisOn && Boolean(live || stored));
	/** The best few lines, for the card under a phone's board. */
	const bestLines = $derived(
		(analysis?.lines ?? [])
			.slice(0, 3)
			.filter(Boolean)
			.map((l) => ({ ...l, sans: pvSans(position.pos, l.pv) }))
	);
	/** From Maia, the moves people are likely to play instead. */
	const likely = $derived(
		engine?.kind === 'human' ? likelySans(position.pos, analysis?.likely ?? []) : undefined
	);
	const showLine = $derived(Boolean(analysis && !outcome));
	const evaluation = $derived.by(() => {
		if (!analysisOn) return undefined;
		if (!live) return stored;
		if (outcome) {
			const win = outcome.winner === 'white' ? 100 : outcome.winner === 'black' ? 0 : 50;
			return { win, label: outcome.winner === 'white' ? '1–0' : outcome.winner ? '0–1' : '½–½' };
		}
		// The stored eval stands in until the live engine has one.
		return best ? { win: winPercent(best), label: formatScore(best) } : stored;
	});

	// How good the move on the board was: the page's own mark, or else what the live engine makes of
	// the positions before and after it.
	const given = $derived(analysisOn ? mark?.(path) : undefined);
	const before = $derived.by(() => {
		if (!live || given || path.length === 0) return undefined;
		const { pos } = positionAt(tree, path.slice(0, -1));
		return { pos, fen: makeFen(pos.toSetup()) };
	});
	const evalBefore = $derived(before && analysis?.evals[before.fen]);
	// Usually the engine saw the position before the move while it was on the board. If not, e.g.
	// after a quick reply or a jump into a line, it's looked up once the board rests.
	$effect(() => {
		if (!before || evalBefore || analysis?.status !== 'ready') return;
		const [a, { pos }] = [analysis, before];
		const timer = setTimeout(() => void a.lookUp(pos), 300);
		return () => clearTimeout(timer);
	});
	const boardMark = $derived.by(() => {
		if (given) return given;
		if (!before || !evalBefore || !position.lastMove) return undefined;
		const after: PositionEval | undefined = outcome
			? { end: outcome.winner ?? 'draw' }
			: analysis?.evals[makeFen(position.pos.toSetup())];
		const best = evalBefore.pv?.[0] === engineUci(before.pos, position.lastMove);
		const v = verdict(before.pos.turn, evalBefore, after, best);
		return v && markOf(v.class);
	});
</script>

<svelte:window {onkeydown} bind:innerWidth={vw} bind:innerHeight={vh} />

{#snippet evalBar()}
	<EvalBar
		win={evaluation?.win}
		label={evaluation?.label}
		orientation={color}
		horizontal={stacked}
	/>
{/snippet}

{#snippet steps()}
	<div class="steps glass">
		<button onclick={first} disabled={path.length === 0} aria-label="First move" title="Home">
			<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 5v14M18 5l-8 7 8 7" /></svg>
		</button>
		<button onclick={back} disabled={path.length === 0} aria-label="Back" title="←">
			<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7" /></svg>
		</button>
		{#if left}
			<button
				class="return"
				onclick={comeBack}
				aria-label="Back to the game, {left.name}"
				title="Back to the game (Esc)"
			>
				<svg viewBox="0 0 24 24" aria-hidden="true">
					<path d="M9 7 4 12l5 5M4 12h11a5 5 0 0 0 5-5V5" />
				</svg>
				<San san={left.name} />
			</button>
		{/if}
		<button onclick={forward} disabled={!next} aria-label="Forward" title="→">
			<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7" /></svg>
		</button>
		<button onclick={last} disabled={!next} aria-label="Last move" title="End">
			<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M18 5v14M6 5l8 7-8 7" /></svg>
		</button>
	</div>
{/snippet}

<div
	class="study"
	class:with-eval={evalWidth > 0}
	class:with-players={player}
	bind:this={study}
	style={size}
>
	{#if evalWidth > 0}
		<div class="eval">
			{#if showEval}{@render evalBar()}{/if}
		</div>
	{/if}
	{#if heading}<div class="heading">{@render heading()}</div>{/if}
	<div class="above" bind:offsetHeight={aboveHeight}>
		{#if topBar}<div class="bar">{@render topBar()}</div>{/if}
		{@render player?.(color === 'white' ? 'black' : 'white')}
	</div>
	<div class="board">
		<Board
			bind:this={boardView}
			pos={position.pos}
			orientation={color}
			lastMove={position.lastMove}
			{hint}
			{preview}
			{shapes}
			{onshapes}
			onmove={onmove && play}
			mark={boardMark}
		/>
		{#if stacked && (showEval || showLine)}
			<!-- What the engine says, as one: who's winning, and the best line under it. -->
			<div class="verdict">
				{#if showEval}<div class="flat-eval">{@render evalBar()}</div>{/if}
				{#if showLine}
					<BestLine
						lines={bestLines}
						{likely}
						ply={path.length}
						error={analysis?.status === 'error' ? analysis.error : undefined}
					/>
				{/if}
			</div>
		{/if}
	</div>
	{#if player}
		<div class="below">{@render player(color)}</div>
	{:else if caption || corner}
		<div class="bar below">
			{#if caption}<p class="caption">{@render caption()}</p>{/if}
			{#if corner}<div class="corner">{@render corner()}</div>{/if}
		</div>
	{/if}
	{#if stepsUnder}{@render steps()}{/if}
	<!-- On a phone, the page's actions go right under the board too, so the main flow never needs a
	     scroll; the moves and notes follow. -->
	{#if stacked && (widget || actions)}
		<div class="actions" class:bare={widget}>
			{@render widget?.()}
			{@render actions?.()}
		</div>
	{/if}

	<div class="side">
		<div class="panel">
			<!-- With one there's nothing to switch between. -->
			{#if tabs.length > 1 || toolbar}
				<div class="top">
					{#if tabs.length > 1}
						<div class="segmented inset" role="tablist">
							{#each tabs as t (t.id)}
								<button
									role="tab"
									id="tab-{t.id}"
									aria-selected={tab === t.id}
									aria-controls="panel-{t.id}"
									onclick={() => (tab = t.id)}
								>
									{t.label}
								</button>
							{/each}
						</div>
					{/if}
					{#if toolbar}<div class="toolbar">{@render toolbar()}</div>{/if}
				</div>
			{/if}
			<div
				class="body"
				class:over={widget && !stacked}
				bind:offsetHeight={bodyShown}
				role={tabs.length > 1 ? 'tabpanel' : undefined}
				id="panel-{tab}"
				aria-labelledby={tabs.length > 1 ? `tab-${tab}` : undefined}
			>
				{#if tab === 'moves'}
					<div class="notation" bind:this={list}>
						<MoveTree
							{tree}
							current={path}
							{color}
							onselect={go}
							{visible}
							comments={false}
							{noted}
							{empty}
							{mark}
							{spent}
							gameLength={game ? follow?.length : undefined}
						/>
					</div>
					{#if content}<div class="notes">{@render content()}</div>{/if}
				{:else if tab === 'analysis' && engines}
					<AnalysisTab
						{engines}
						{engine}
						{analysis}
						on={analysisOn}
						pos={position.pos}
						ply={path.length}
						{outcome}
						ontoggle={() => {
							analysisOn = !analysisOn;
							if (rememberAnalysis) remember('analysis', analysisOn ? 'on' : 'off');
						}}
						onengine={(id: string) => {
							engineId = id;
							remember('engine', id);
						}}
						{rating}
						onrating={(r: number) => {
							chosenRating = r;
							remember('rating', String(r));
						}}
						onpreview={(moves: Move[]) => (hovered = { pos: position.pos, moves })}
					/>
					{#if content && engines.length}<div class="under">{@render content()}</div>{/if}
				{:else}
					<div class="notes">{@render content?.()}</div>
				{/if}
			</div>
			{#if actions && !stacked}
				<div class="actions">{@render actions()}</div>
			{/if}
			{#if widget && !stacked}
				<!-- A focusable separator is a control: it drags, and the arrow keys move it. -->
				<!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
				<div
					class="grip"
					class:idle={collapsed}
					onfocusin={() => (writing = true)}
					onfocusout={leave}
					role="separator"
					tabindex="0"
					aria-orientation="horizontal"
					aria-label="Resize"
					aria-controls="widget"
					aria-valuenow={Math.min(widgetMost, Math.max(WIDGET_MIN, widgetShown))}
					aria-valuemin={WIDGET_MIN}
					aria-valuemax={widgetMost}
					onpointerdown={grab}
					onpointermove={drag}
					onpointerup={release}
					onpointercancel={release}
					onkeydown={nudge}
				></div>
				<div
					class="widget"
					id="widget"
					onfocusin={() => (writing = true)}
					onfocusout={leave}
					bind:this={widgetEl}
					bind:offsetHeight={widgetShown}
					style:height="{collapsed ? WIDGET_LINE : widgetHeight}px"
				>
					{@render widget()}
				</div>
			{/if}
			{#if footer}<div class="footer">{@render footer()}</div>{/if}
			{#if !stepsUnder}{@render steps()}{/if}
		</div>
	</div>
</div>

<style>
	.study {
		/* Before the window is measured, and without JavaScript. */
		--board-size: clamp(18rem, 100svh - 10rem, 32rem);
		--panel: minmax(18rem, 26rem);
		display: grid;
		grid-template-columns: var(--board-size) 24px var(--panel);
		grid-template-rows: minmax(48px, auto) var(--board-size) var(--below, 48px) auto;
		grid-template-areas:
			'above . heading'
			'board . panel'
			'below . .'
			'steps . .';
	}
	.with-eval {
		grid-template-columns: 40px 8px var(--board-size) 24px var(--panel);
		grid-template-areas:
			'. . above . heading'
			'eval . board . panel'
			'. . below . .'
			'. . steps . .';
	}
	.eval {
		grid-area: eval;
	}
	.above {
		grid-area: above;
		min-width: 0;
	}
	.above .bar {
		min-height: 48px;
	}
	/* As tall as a player's bar, to be level with it. */
	.heading {
		grid-area: heading;
		display: flex;
		align-items: center;
		height: 2.75rem;
		min-width: 0;
		font-size: var(--text-s);
		color: var(--fg-muted);
	}
	.heading > :global(*) {
		min-width: 0;
		margin: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.board {
		grid-area: board;
	}
	.below {
		grid-area: below;
	}
	.bar {
		display: flex;
		align-items: center;
		gap: var(--space-4);
		min-width: 0;
	}
	.bar > :global(*) {
		margin: 0;
		white-space: nowrap;
	}
	.caption {
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		font-size: var(--text-s);
		color: var(--fg-muted);
	}
	.caption :global(.san) {
		font-weight: 600;
		color: var(--fg);
	}
	.corner {
		margin-left: auto;
		font-size: var(--text-s);
	}
	.side {
		grid-area: panel;
		display: flex;
		flex-direction: column;
		min-height: 0;
		/* It fills the rows beside the board, but a long move list mustn't grow them: the bar above
		   would stretch to fit it, and the board shrink to make room. */
		contain: size;
	}
	.panel {
		flex: 1;
		display: flex;
		flex-direction: column;
		min-height: 9rem;
		border: 1px solid var(--border);
		border-radius: var(--radius-l);
		background: var(--bg-panel);
		overflow: hidden;
	}
	.top {
		flex: none;
		display: flex;
		align-items: center;
		gap: var(--space-2);
		margin: var(--space-2) var(--space-2) var(--space-1);
	}
	.toolbar {
		flex: none;
		display: flex;
		align-items: center;
		gap: var(--space-1);
		margin-left: auto;
	}
	/* As tall as the tabs beside them. */
	.toolbar :global(:is(button, .button):not([popover] *)) {
		min-height: 2rem;
		padding: 0 var(--space-3);
		border-radius: var(--radius-m);
		font-size: var(--text-s);
	}
	/* Under a finger the tabs grow, and these with them. */
	@media (pointer: coarse), (max-width: 760px) {
		.toolbar :global(:is(button, .button):not([popover] *)) {
			min-height: 3rem;
			font-size: var(--text-m);
		}
	}
	.body {
		flex: 1;
		min-height: 0;
		overflow-y: auto;
		overscroll-behavior: contain;
		scrollbar-width: thin;
		scrollbar-color: var(--bg-hover) transparent;
	}
	/* On a short window the widget gives way before the moves do. */
	.body.over {
		min-height: 7.5rem;
	}
	/* Nor may a question over the steps push them out. */
	:where(.panel:has(.footer)) .body.over {
		min-height: 2.5rem;
	}
	.notation {
		padding: var(--space-2) 0;
	}
	/* Set like the Analysis tab above it. */
	.under {
		padding: var(--space-4);
	}
	.notes {
		display: grid;
		gap: var(--space-3);
		align-content: start;
		padding: var(--space-4);
		font-size: var(--text-s);
	}
	.notes :global(p) {
		margin: 0;
	}
	.actions {
		display: grid;
		gap: var(--space-3);
		padding: var(--space-3) var(--space-4);
		font-size: var(--text-m);
	}
	/* A field in the panel, lit while you're writing in it. */
	.widget {
		flex: 0 1 auto;
		min-height: 3rem;
		margin: 0 var(--space-2) var(--space-2);
		border: 1px solid var(--border-strong);
		border-radius: var(--radius-m);
		background: var(--bg-deep);
		font-size: var(--text-m);
		overflow: hidden;
		transition: border-color var(--ease);
	}
	.widget:focus-within {
		border-color: var(--accent);
	}
	/* The space over the widget, with a short bar to drag. */
	.grip {
		flex: none;
		display: grid;
		place-items: center;
		height: var(--space-4);
		cursor: ns-resize;
		touch-action: none;
	}
	/* Nothing to resize while the widget is one line. */
	.grip.idle {
		height: var(--space-2);
		visibility: hidden;
	}
	.grip::after {
		content: '';
		width: 2rem;
		height: 3px;
		border-radius: 2px;
		background: var(--border-strong);
	}
	.grip:hover::after,
	.grip:focus-visible::after {
		background: var(--accent);
	}
	.footer {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-2);
		padding: var(--space-2) var(--space-3) var(--space-3);
		font-size: var(--text-m);
	}
	.footer :global(p) {
		margin: 0;
	}
	/* The page has nothing to ask right now. */
	.actions:not(:has(> :global(*))) {
		display: none;
	}
	.actions :global(p) {
		margin: 0;
	}
	/* The move controls, as wide as the board they float under, or the panel they're in. */
	.steps {
		grid-area: steps;
		display: flex;
		gap: var(--space-1);
		margin: var(--space-2) 0;
		padding: 3px;
		border-radius: 999px;
	}
	.side .steps {
		flex: none;
		margin: 0 var(--space-2) var(--space-2);
	}
	.steps button {
		flex: 1;
		padding: 0;
		border: none;
		border-radius: 999px;
		background: none;
		color: var(--fg);
	}
	.steps button:hover:not(:disabled) {
		background: rgb(255 255 255 / 0.12);
	}
	.steps button:active:not(:disabled) {
		background: var(--glass-active);
	}
	.steps button:disabled {
		color: var(--fg-muted);
		opacity: 0.45;
	}
	/* The way back to the game, amid the steps while the board is off it. */
	.steps .return {
		flex: none;
		display: flex;
		align-items: center;
		justify-content: center;
		gap: var(--space-2);
		width: auto;
		padding: 0 var(--space-4);
		background: var(--accent);
		color: var(--on-accent);
		font-size: var(--text-m);
		font-weight: 600;
		white-space: nowrap;
	}
	.steps .return:hover:not(:disabled) {
		background: color-mix(in srgb, var(--accent) 85%, white);
	}
	.steps svg {
		width: 1.125rem;
		height: 1.125rem;
		fill: none;
		stroke: currentColor;
		stroke-width: 2;
		stroke-linecap: round;
		stroke-linejoin: round;
	}
	/* A window so short, e.g. a phone on its side, that the footer wouldn't fit otherwise. */
	@media (max-height: 480px) {
		.body.over {
			min-height: 0;
		}
		.widget {
			min-height: 2rem;
		}
	}
	/* A phone: the board nearly edge to edge, everything else full width and tight under it. */
	@media (max-width: 760px) {
		.study {
			--board-size: calc(100% - 16px);
			grid-template-columns: minmax(0, 1fr);
			grid-template-rows: repeat(7, auto);
			grid-template-areas: 'top' 'above' 'board' 'steps' 'below' 'actions' 'panel';
		}
		.board {
			justify-self: center;
			width: var(--board-size);
		}
		/* Under the board, so turning analysis on doesn't move it. */
		.verdict {
			margin-top: 6px;
			border: 1px solid var(--border-strong);
			border-radius: var(--radius-m);
			background: var(--bg-panel);
			overflow: hidden;
		}
		.flat-eval {
			height: 20px;
		}
		/* The players stay right over and under the board. */
		.with-players {
			grid-template-areas: 'top' 'above' 'board' 'below' 'steps' 'actions' 'panel';
		}
		.above .bar {
			min-height: 44px;
		}
		.heading {
			grid-area: top;
			height: 2.5rem;
			padding: 0 var(--space-4);
		}
		.heading:has(> :global(.back)) {
			gap: var(--space-3);
			/* The back button, and a little space over and under it. */
			height: calc(var(--tap) + 2 * var(--space-1));
		}
		.study > .actions {
			grid-area: actions;
			margin: 0 var(--space-2) var(--space-2);
			padding: var(--space-3);
			border-radius: var(--radius-l);
			background: var(--bg-panel);
		}
		.study > .bare {
			gap: 0;
			padding: 0;
			border: 1px solid var(--border-strong);
			transition: border-color var(--ease);
		}
		.study > .bare:focus-within {
			border-color: var(--accent);
		}
		.bar {
			min-height: 44px;
			flex-wrap: wrap;
			gap: var(--space-1) var(--space-3);
			padding: var(--space-1) var(--space-4);
		}
		.side {
			contain: none;
			padding: 0 var(--space-2);
		}
		.steps {
			margin-inline: var(--space-2);
		}
		.panel {
			min-height: 0;
		}
		.body {
			max-height: 24rem;
		}
	}
</style>
