<script lang="ts">
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import type { Move } from 'chessops/types';
	import { makeSan } from 'chessops/san';
	import { makeUci, parseUci } from 'chessops/util';
	import Player from '#lib/components/Player.svelte';
	import San from '#lib/components/San.svelte';
	import Study from '#lib/components/Study.svelte';
	import { evaluate, judgeMove } from '#lib/evaluate.js';
	import { clocksAt, formatTimeControl, gameTree, moveTimes, replay } from '#lib/games.js';
	import { whiteWin, type PositionEval } from '#lib/review.js';
	import type { Shape } from '#lib/shapes.js';
	import type { Tab } from '#lib/study.js';
	import {
		CAUSES,
		judgeByLines,
		REFUTATION_PLIES,
		refutationOver,
		resultFor,
		type Cause,
		type TopLine
	} from '#lib/targets.js';
	import { causeOf, moveTips } from '#lib/tips.js';
	import { addMove, positionAt, type Path, type Tree } from '#lib/tree.js';
	import { pvSans } from '#lib/uci.js';
	import type { PageData } from './$types';

	/** One game's review; the page starts a new one for each game. */
	let { data }: { data: PageData } = $props();

	type Outcome = 'solved' | 'hinted' | 'missed';
	type Step = 'hunt' | 'refute' | 'better' | 'diagnose' | 'done';

	// svelte-ignore state_referenced_locally
	const { game: g, review, engine, nothing, bookPlies } = data;
	const side = review.side;
	const opponent = side === 'white' ? 'black' : 'white';
	const evals: PositionEval[] = review.evals ?? [];
	const mainLine = g.moves.map(() => 0);
	const { ucis, fens } = replay(g.moves);
	/** Rules of thumb on why each move went wrong. */
	const tips = moveTips({ ucis, fens, ...g }, evals, bookPlies);
	const line = (plies: number): Path => mainLine.slice(0, plies);
	const targets = $state(review.targets.map((t) => ({ ...t })));
	const isTarget = (ply: number) => targets.some((t) => t.ply === ply);
	/** Whose move a ply is. */
	const mine = (ply: number) => (ply % 2 === 1) === (side === 'white');
	const moveName = (ply: number) =>
		`${Math.ceil(ply / 2)}${ply % 2 === 1 ? '.' : '…'} ${g.moves[ply - 1]}`;

	// Replaced, never changed in place: addMove clones it.
	let tree = $state.raw<Tree>(gameTree(g.moves));
	let path = $state<Path>([]);

	// Where the review starts: the hunt, else the first moment not done, else it's done.
	const resumeAt = review.targets.findIndex((t) => !t.cause);
	const resume: Step =
		nothing || !review.evals
			? 'done'
			: review.targets.every((t) => !t.found)
				? 'hunt'
				: resumeAt === -1
					? 'done'
					: 'refute';
	let step = $state<Step>(resume);
	// The hunt starts on the notes, where you flag moves.
	let tab = $state<Tab>(resume === 'hunt' ? 'notes' : 'moves');
	let index = $state(Math.max(0, resumeAt));
	const target = $derived(targets[index]);

	// The hunt: your marks on the first look and the second, and how far it's got.
	let first = $state<number[]>([]);
	let second = $state<number[]>([]);
	let pass = $state<1 | 2 | 'revealed'>(1);
	const marked = $derived(pass === 1 ? first : second);
	const found = $derived(targets.filter((t) => first.includes(t.ply) || second.includes(t.ply)));
	const foundFirst = $derived(targets.filter((t) => first.includes(t.ply)).length);
	const wrong = $derived([...first, ...second].filter((p) => !isTarget(p)));
	const ply = $derived(path.every((i) => i === 0) ? path.length : undefined);
	const markable = $derived(
		step === 'hunt' &&
			pass !== 'revealed' &&
			ply !== undefined &&
			ply > 0 &&
			mine(ply) &&
			!(pass === 2 && first.includes(ply))
	);

	/** Whether the hunt's instructions are open, under the ? beside Flag. */
	let help = $state(false);

	function toggleMark() {
		if (!markable || ply === undefined) return;
		const list = pass === 1 ? first : second;
		const at = list.indexOf(ply);
		if (at === -1) list.push(ply);
		else list.splice(at, 1);
	}

	let saving = $state(false);
	let saveError = $state<string>();

	async function post(url: string, body: unknown, method = 'POST') {
		saving = true;
		saveError = undefined;
		try {
			const res = await fetch(url, {
				method,
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify(body)
			});
			if (!res.ok) throw new Error(String(res.status));
			return res.status === 204 ? undefined : ((await res.json()) as unknown);
		} catch {
			saveError = 'That wasn’t saved. Check the connection and try again.';
			throw new Error('not saved');
		} finally {
			saving = false;
		}
	}

	function submitMarks() {
		if (pass === 1 && found.length < targets.length) pass = 2;
		else pass = 'revealed';
	}

	async function startMoments() {
		await post(`/review/${review.id}/hunt`, { first, second });
		for (const t of targets) {
			t.found = first.includes(t.ply) ? 'first' : second.includes(t.ply) ? 'second' : 'revealed';
		}
		begin(0);
	}

	// Notes on what you were thinking, saved a moment after you stop typing.
	let notes = $state<Record<string, string>>({ ...review.notes });
	let noteTimer: ReturnType<typeof setTimeout> | undefined;
	function setNote(at: number, text: string) {
		notes[at] = text;
		clearTimeout(noteTimer);
		noteTimer = setTimeout(
			() => void post(`/review/${review.id}/notes`, notes, 'PUT').catch(() => {}),
			500
		);
	}

	// Solving a moment: the refutation (you play the opponent's side after your mistake), then
	// the move you should have played. `at` is where the board is while solving. The moment's
	// stored top lines judge moves and give the engine's replies; only what they can't say goes to
	// the engine.
	let at = $state<Path>([]);
	/** The engine's best line where the board is, and the stored top lines there, if any. */
	let best = $state<TopLine>();
	let stored = $state<TopLine[]>();
	/** The refutation's moves so far, as UCI, to find its stored lines. */
	let route: string[] = [];
	let played = $state(0);
	let hints = $state(0);
	let tries = $state(0);
	let checking = $state(false);
	let solved = $state<Outcome>();
	let message = $state<string>();
	let reveal = $state<Move>();
	const outcomes = $state<{ refutation: Outcome | null; better?: Outcome }>({ refutation: null });
	let cause = $state<Cause>();
	let lesson = $state('');

	/** A stored eval as a top line. */
	const lineOf = (e: PositionEval | undefined): TopLine | undefined => {
		const win = e && whiteWin(e);
		return win === undefined || !e?.pv?.length ? undefined : { pv: e.pv, win };
	};
	function here(lines: TopLine[] | undefined, fallback?: TopLine) {
		stored = lines?.length ? lines : undefined;
		best = stored?.[0] ?? fallback;
	}

	function begin(i: number) {
		index = i;
		outcomes.refutation = null;
		outcomes.better = undefined;
		cause = undefined;
		lesson = '';
		start(targets[i].kind === 'mistake' ? 'refute' : 'better');
	}

	function start(s: 'refute' | 'better') {
		step = s;
		tree = gameTree(g.moves);
		const plies = s === 'refute' ? target.ply : target.ply - 1;
		at = line(plies);
		path = at;
		const lines = target.lines;
		here(s === 'refute' ? lines?.refutation[''] : lines?.better, lineOf(evals[plies]));
		route = [];
		played = 0;
		hints = 0;
		tries = 0;
		solved = undefined;
		message = undefined;
		reveal = undefined;
	}
	if (resume === 'refute') begin(resumeAt);

	const position = $derived(positionAt(tree, at).pos);
	const bestMove = $derived(best?.pv[0] ? parseUci(best.pv[0]) : undefined);
	const bestSan = $derived(best?.pv[0] ? pvSans(position, best.pv.slice(0, 1))[0] : undefined);
	const hintShapes = $derived.by((): Shape[] => {
		if (solved || !bestMove || !('from' in bestMove)) return [];
		const sq = (s: number) => 'abcdefgh'[s % 8] + (Math.floor(s / 8) + 1);
		return [
			...(hints >= 1 ? [`Y${sq(bestMove.from)}`] : []),
			...(hints >= 2 ? [`Y${sq(bestMove.to)}`] : [])
		];
	});

	function play(move: Move) {
		const result = addMove(tree, at, move);
		tree = result.tree;
		at = result.path;
		path = at;
	}

	/** How many legal moves the side to move has. */
	const legalMoves = (pos: typeof position) =>
		[...pos.allDests().values()].reduce((n, dests) => n + dests.size(), 0);

	async function onmove(move: Move) {
		if (checking || solved || !best) return;
		const pos = position;
		const san = makeSan(pos, move);
		const uci = makeUci(move);
		if (step === 'better' && uci === ucis[target.ply - 1]) {
			message = `${san} is what you played. Look for something better.`;
			tries++;
			return;
		}
		// A move that isn't taken comes off the board again, and out of the move list.
		const from = { tree, at };
		play(move);
		message = undefined;
		let ok = stored && judgeByLines(stored, uci, pos.turn, legalMoves(pos));
		let after: PositionEval | undefined;
		try {
			if (ok === undefined) {
				checking = true;
				({ ok, after } = await judgeMove(engine.id, pos, best, move));
			}
			if (!ok) {
				tries++;
				message = `${san} isn’t good enough. Try again.`;
				({ tree, at } = from);
				path = at;
				return;
			}
			played++;
			if (step === 'better') {
				message =
					bestSan && bestSan !== san
						? `${san} works. The engine’s choice was ${bestSan}.`
						: `${san} is the move.`;
				return finishStep(tries || hints ? 'hinted' : 'solved');
			}
			// The engine's answer: from the stored line you're on, else from the engine.
			const line = stored?.find((l) => l.pv[0] === uci);
			if (!line) {
				checking = true;
				after ??= await evaluate(engine.id, positionAt(tree, at).pos);
			}
			const [reply, next] = line ? line.pv.slice(1) : (after?.pv ?? []);
			await answer(san, uci, reply, next);
		} catch (e) {
			({ tree, at } = from);
			path = at;
			message = (e as Error).message;
		} finally {
			checking = false;
		}
	}

	/**
	 * The opponent's side of a refutation: the engine answers with `reply`, and it goes on while
	 * it's forcing, judging by `next`, the engine's move after that.
	 */
	async function answer(san: string, uci: string, reply?: string, next?: string) {
		const pos = positionAt(tree, at).pos;
		const move = reply && parseUci(reply);
		if (!move || pos.isEnd() || !pos.isLegal(move)) {
			message = `${san}: that’s the refutation.`;
			return finishStep(tries || hints ? 'hinted' : 'solved');
		}
		const replySan = makeSan(pos, move);
		play(move);
		played++;
		const then = positionAt(tree, at).pos;
		const nextMove = next && parseUci(next);
		const nextSan = nextMove && then.isLegal(nextMove) ? makeSan(then, nextMove) : undefined;
		if (refutationOver(played, replySan, nextSan) || then.isEnd()) {
			message = `${san}, and after ${replySan} the point is made.`;
			return finishStep(tries || hints ? 'hinted' : 'solved');
		}
		route = [...route, uci, reply];
		const lines = target.lines?.refutation[route.join(' ')];
		if (lines?.length) here(lines);
		else {
			checking = true;
			here(undefined, lineOf(await evaluate(engine.id, then)));
		}
		hints = 0;
		message = `Good. After ${replySan}, keep going.`;
	}

	function finishStep(outcome: Outcome) {
		solved = outcome;
		if (step === 'refute') outcomes.refutation = outcome;
		else outcomes.better = outcome;
	}

	function giveUp() {
		if (!bestMove || !best || checking) return;
		reveal = bestMove;
		const limit = step === 'refute' ? REFUTATION_PLIES - played : REFUTATION_PLIES;
		message = `The move was ${bestSan}. The engine’s line follows.`;
		for (const uci of best.pv.slice(0, limit)) {
			const move = parseUci(uci);
			if (!move || !positionAt(tree, at).pos.isLegal(move)) break;
			play(move);
		}
		finishStep('missed');
	}

	function nextStep() {
		if (step === 'refute') start('better');
		else {
			step = 'diagnose';
			tree = gameTree(g.moves);
			path = line(target.ply);
			cause ??= causeOf(tips[target.ply - 1].tips);
		}
	}

	async function saveMoment() {
		if (!cause || !outcomes.better) return;
		const { left } = (await post(`/review/${review.id}/targets/${target.id}`, {
			refutation: outcomes.refutation,
			better: outcomes.better,
			cause,
			lesson
		})) as { left: number };
		Object.assign(target, { ...outcomes, cause, lesson: lesson.trim() || null });
		if (left === 0 || index + 1 >= targets.length) {
			step = 'done';
			path = [];
		} else begin(index + 1);
	}

	const SYMBOLS: Record<string, string> = { inaccuracy: '?!', mistake: '?', blunder: '??' };
	function mark(p: Path) {
		if (p.length === 0 || p.some((i) => i !== 0)) return undefined;
		const n = p.length;
		const target = targets.find((t) => t.ply === n);
		const flagged = first.includes(n) || second.includes(n);
		if (step === 'hunt' && pass !== 'revealed') {
			if (first.includes(n) && pass === 2) {
				return target
					? { id: 'found', label: 'Found', symbol: '✓' }
					: { id: 'wrong', label: 'Not here', symbol: '✗' };
			}
			return flagged ? { id: 'flag', label: 'Flagged', symbol: '⚑' } : undefined;
		}
		if (target) {
			return target.found === 'revealed' || (!target.found && !flagged)
				? {
						id: target.class,
						label: target.kind === 'missed' ? 'Missed chance' : 'Missed',
						symbol: SYMBOLS[target.class] ?? '?'
					}
				: { id: 'found', label: 'Found', symbol: '✓' };
		}
		if (step === 'hunt' && flagged) return { id: 'wrong', label: 'Not here', symbol: '✗' };
		return undefined;
	}

	const FOUND = { first: 'found', second: 'found on a second look', revealed: 'not found' };
	const OUTCOMES = { solved: 'solved', hinted: 'solved with help', missed: 'shown' };
	const CLASS_NAMES: Record<string, string> = {
		inaccuracy: 'an inaccuracy',
		mistake: 'a mistake',
		blunder: 'a blunder'
	};

	function onkeydown(e: KeyboardEvent) {
		const el = e.target as HTMLElement | null;
		if (el?.closest('input, textarea, select, [contenteditable]')) return;
		if (e.metaKey || e.ctrlKey || e.altKey) return;
		if (step === 'hunt' && e.key === 'f') toggleMark();
		else if (step === 'diagnose' && /^[1-7]$/.test(e.key)) cause = CAUSES[Number(e.key) - 1].id;
		else return;
		e.preventDefault();
	}

	/** Each side's clock where the board is, or where it left the game for a side line. */
	const clocks = $derived.by(() => {
		const off = path.findIndex((i) => i !== 0);
		return clocksAt(
			g.clocks,
			g.timeControl,
			Math.min(g.moves.length, off === -1 ? path.length : off)
		);
	});
	/** Still to do: it can be skipped or archived. */
	const inbox = $derived(step !== 'done' && review.status === 'inbox');
	/** How long each of the game's moves took. */
	const times = moveTimes(g.clocks, g.timeControl);
	const spent = (p: Path) =>
		p.length > 0 && p.every((i) => i === 0) ? times[p.length - 1] : undefined;

	const day = (d: Date) =>
		d.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
	/** How one of the game's other reviews went, in a few words. */
	function summary(r: PageData['reviews'][number]) {
		if (r.status === 'waiting') return 'being prepared';
		if (r.status === 'archived') return 'archived';
		if (r.targets === 0) return 'nothing to review';
		if (r.status === 'inbox') return 'not finished';
		return r.found === null
			? `${r.targets} moment${r.targets === 1 ? '' : 's'}`
			: `found ${r.found} of ${r.targets} on the first look`;
	}

	/** A moment's steps: a chance you missed has no mistake to punish. */
	const stages = $derived(
		[
			{ id: 'hunt', label: 'Flag it' },
			{ id: 'refute', label: 'Punish it' },
			{ id: 'better', label: 'Play better' },
			{ id: 'diagnose', label: 'Say why' }
		].filter((s) => s.id !== 'refute' || target?.kind === 'mistake')
	);

	const RESULTS = { won: 'Won', lost: 'Lost', drawn: 'Drawn' };
	const result = resultFor(g.result, side);
	const about = [
		result ? RESULTS[result] : 'Unfinished',
		g.timeControl && formatTimeControl(g.timeControl),
		g.playedAt && day(g.playedAt)
	]
		.filter(Boolean)
		.join(', ');
	const gameHref = $derived(
		review.databaseId
			? resolve('/databases/[id]/games/[game]', { id: review.databaseId, game: g.id })
			: undefined
	);
</script>

<svelte:window {onkeydown} />
<svelte:head><title>Review: {g.white} vs {g.black} · Blunderproof</title></svelte:head>

{#snippet head()}
	<div class="head">
		<div class="title">
			<h1>Your game against {g[opponent]}</h1>
			<p class="meta">{about}</p>
		</div>
		{#if inbox}
			<div class="controls">
				<form method="POST" action="?/archive" use:enhance>
					<button>Archive</button>
				</form>
				{#if data.next}
					<a class="button" href={resolve('/review/[id]', { id: data.next })}>Skip</a>
				{/if}
			</div>
		{/if}
	</div>
{/snippet}

{#snippet player(color: 'white' | 'black')}
	<Player
		{color}
		name={g[color]}
		elo={color === 'white' ? g.whiteElo : g.blackElo}
		clock={clocks && { seconds: clocks[color], running: clocks.running === color }}
	/>
{/snippet}

<!-- Where you are in a moment: what's done, what you're on, what's next. -->
{#snippet progress()}
	<p class="count">Moment {index + 1} of {targets.length}</p>
	<ol class="stepper" aria-label="Steps">
		{#each stages as s, i (s.id)}
			{@const now = stages.findIndex((s) => s.id === step)}
			<li class:past={i < now} aria-current={i === now ? 'step' : undefined}>
				<span class="dot" aria-hidden="true">
					{#if i < now}<svg viewBox="0 0 24 24"><path d="M6 12.5l4 4L18 8" /></svg>{:else}{i +
							1}{/if}
				</span>
				{s.label}
			</li>
		{/each}
	</ol>
{/snippet}

{#snippet notesTab()}
	{#if step === 'done' && !nothing && review.evals}
		<form class="again" method="POST" action="?/again" use:enhance>
			<button class="primary">New Review</button>
		</form>
	{/if}
	{#if step === 'hunt' && pass !== 'revealed'}
		<div class="hunt">
			{#if markable}
				<button
					class="flag"
					class:flagged={ply !== undefined && marked.includes(ply)}
					onclick={toggleMark}
					aria-pressed={ply !== undefined && marked.includes(ply)}
					title="F"
				>
					⚑ {ply !== undefined && marked.includes(ply) ? 'Flagged' : 'Flag this move'}
				</button>
			{/if}
			<button
				class="help"
				onclick={() => (help = !help)}
				aria-expanded={help}
				aria-controls="hunt-help"
				aria-label="How this works"
				title="How this works"
			>
				?
			</button>
		</div>
		{#if help}
			<p id="hunt-help" class="muted">
				Step through the game before the engine says anything. Flag the moves where you think you
				went wrong: mistakes, and chances to punish theirs that you missed. Note what you were
				thinking as you go. At the end of the game, the check finishes.
			</p>
		{/if}
	{/if}
	{#if ply && ply > 0 && mine(ply)}
		<label class="note">
			<span>What were you thinking at <San san={g.moves[ply - 1]} />?</span>
			<textarea
				rows="4"
				value={notes[ply] ?? ''}
				oninput={(e) => setNote(ply, e.currentTarget.value)}
				placeholder="Before the engine says anything: what did you see, fear, plan?"></textarea>
		</label>
	{:else}
		<p class="muted">Go to one of your moves to note what you were thinking.</p>
	{/if}
	{@const noted = Object.keys(notes)
		.filter((p) => notes[p]?.trim())
		.map(Number)
		.sort((a, b) => a - b)}
	{#if noted.length}
		<ul class="noted">
			{#each noted as p (p)}
				<li>
					<button class="link" onclick={() => (path = line(p))}>{moveName(p)}</button>
					{notes[p]}
				</li>
			{/each}
		</ul>
	{/if}
	{#if data.reviews.length}
		<h3>Past reviews</h3>
		<ul class="past">
			{#each data.reviews as r (r.id)}
				<li>
					<a href={resolve('/review/[id]', { id: r.id })}>{day(r.reviewedAt ?? r.addedAt)}</a>
					<span class="muted">· {summary(r)}</span>
				</li>
			{/each}
		</ul>
	{/if}
{/snippet}

{#snippet actions()}
	<div class="text" aria-live="polite">
		{#if !review.evals}
			<p class="error" role="alert">
				The analysis this review needs is gone. Analyse the game again with {engine.name}.
			</p>
		{:else if step === 'hunt'}
			{#if pass === 2}
				<p class="verdict" role="status">
					You found {foundFirst} of {targets.length}.{#if wrong.length}
						{wrong.length} flagged move{wrong.length === 1 ? ' isn’t' : 's aren’t'} critical.{/if}
					Look again: {targets.length - found.length} left.
				</p>
			{:else}
				<p class="verdict" role="status">
					{#if found.length === targets.length}
						You found {found.length === 1 ? 'it' : `all ${found.length}`}{foundFirst < found.length
							? `, ${foundFirst} on the first look`
							: ''}.
					{:else}
						You found {found.length} of {targets.length}. The rest are marked in the move list.
					{/if}
					{#if wrong.length}
						{wrong.length} flagged move{wrong.length === 1 ? ' wasn’t' : 's weren’t'} critical.{/if}
				</p>
			{/if}
			{#if pass === 'revealed'}
				<div class="buttons">
					<button class="primary" disabled={saving} onclick={() => startMoments().catch(() => {})}>
						Go through {targets.length === 1 ? 'it' : 'them'}
					</button>
				</div>
			{/if}
		{:else if step === 'refute' || step === 'better'}
			{@render progress()}
			{#if step === 'refute'}
				<h2>Punish your move <San san={g.moves[target.ply - 1]} /></h2>
				<p class="muted">
					It was {CLASS_NAMES[target.class]}. Play {opponent}’s side and show why: the engine
					answers for you.
				</p>
			{:else}
				<h2>
					Find the move you should have played instead of <San san={g.moves[target.ply - 1]} />
				</h2>
				{#if target.kind === 'missed'}
					<p class="muted">
						{moveName(target.ply - 1)} gave you a chance, and your move let it go.
					</p>
				{/if}
			{/if}
			{#if notes[target.ply]}<p class="thought">You thought: “{notes[target.ply]}”</p>{/if}
			{#if checking}<p class="muted" role="status">Checking with {engine.name}…</p>{/if}
			{#if message}<p class="verdict" class:good={solved && solved !== 'missed'} role="status">
					{message}
				</p>{/if}
			<div class="buttons">
				{#if solved}
					<button class="primary" onclick={nextStep}>
						{step === 'refute' ? 'Find the better move' : 'Why did it happen?'}
					</button>
				{:else}
					<button onclick={() => hints++} disabled={checking || hints >= 2 || !bestMove}>
						{hints === 0 ? 'Hint: the piece' : 'Hint: the square'}
					</button>
					<button onclick={giveUp} disabled={checking || !bestMove}>Give up</button>
				{/if}
			</div>
		{:else if step === 'diagnose'}
			{@render progress()}
			<h2>Why did you play <San san={g.moves[target.ply - 1]} />?</h2>
			{#if notes[target.ply]}<p class="thought">You thought: “{notes[target.ply]}”</p>{/if}
			{#if tips[target.ply - 1].tips.length}
				<ul class="tips" aria-label="Tips">
					{#each tips[target.ply - 1].tips as t (t.kind)}
						<li><strong>{t.label}:</strong> {t.detail}</li>
					{/each}
				</ul>
			{/if}
			<div class="causes" role="radiogroup" aria-label="Cause">
				{#each CAUSES as c, i (c.id)}
					<button
						role="radio"
						aria-checked={cause === c.id}
						class:chosen={cause === c.id}
						onclick={() => (cause = c.id)}
					>
						<span class="key">{i + 1}</span>
						{c.label}
					</button>
				{/each}
			</div>
			<label class="lesson">
				<span>Lesson <span class="muted">(optional)</span></span>
				<input bind:value={lesson} maxlength="500" placeholder="Next time, I’ll…" />
			</label>
			<div class="buttons">
				<button
					class="primary"
					disabled={!cause || saving}
					onclick={() => saveMoment().catch(() => {})}
				>
					{index + 1 < targets.length ? 'Next moment' : 'Finish'}
				</button>
			</div>
		{:else}
			{#if nothing}
				<p class="verdict" role="status">
					Nothing to review: no mistakes or missed chances while the game was still open.
				</p>
			{:else}
				<p class="verdict" role="status">
					Reviewed{review.reviewedAt
						? ` ${review.reviewedAt.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' })}`
						: ''}.
				</p>
				{#if targets.some((t) => t.found)}
					<p>
						You found {targets.filter((t) => t.found === 'first').length} of {targets.length} on your
						first look.
					</p>
				{/if}
				<ol class="moments" aria-label="Moments">
					{#each targets as t (t.id)}
						<li class:here={ply === t.ply}>
							<button class="link" onclick={() => (path = line(t.ply))}>{moveName(t.ply)}</button>
							<span class="class {t.class}">{t.kind === 'missed' ? 'missed chance' : t.class}</span>
							{#if t.found}<span class="muted">{` · ${FOUND[t.found]}`}</span>{/if}
							<p class="steps">
								{[
									t.refutation && `Refutation ${OUTCOMES[t.refutation]}`,
									`Better move ${t.better ? OUTCOMES[t.better] : 'not tried'}`,
									CAUSES.find((c) => c.id === t.cause)?.label
								]
									.filter(Boolean)
									.join(' · ')}
							</p>
							{#if t.lesson}<p class="lesson">{t.lesson}</p>{/if}
						</li>
					{/each}
				</ol>
			{/if}
			<div class="buttons links">
				{#if data.next}
					<a class="button primary" href={resolve('/review/[id]', { id: data.next })}>
						Next game
					</a>
				{:else}
					<a class="button primary" href={resolve('/inbox')}>Back to Inbox</a>
				{/if}
				{#if gameHref}<a href={gameHref}>See the analysis</a>{/if}
			</div>
		{/if}
		{#if saveError}<p class="error" role="alert">{saveError}</p>{/if}
	</div>
{/snippet}

<Study
	top={head}
	{tree}
	{path}
	onselect={(p: Path) => (path = p)}
	color={step === 'refute' ? opponent : side}
	follow={step === 'hunt' || step === 'done' ? mainLine : at}
	bind:tab
	onmove={(step === 'refute' || step === 'better') && !solved && path.join() === at.join()
		? onmove
		: undefined}
	hint={reveal}
	shapes={hintShapes}
	mark={step === 'done' && nothing ? undefined : mark}
	{player}
	{spent}
	actionsLead
	notes={notesTab}
	notesLabel="Review"
	notesFirst={false}
	actions={step === 'hunt' && pass === 1 && review.evals && !saveError ? undefined : actions}
	finish={step === 'hunt' && pass !== 'revealed' && ply === g.moves.length
		? { label: pass === 1 ? 'Done flagging' : 'Done', onclick: submitMarks }
		: undefined}
/>

<style>
	.head {
		flex: 1;
		min-width: 0;
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-1) var(--space-4);
	}
	.title {
		flex: 1 1 12rem;
		min-width: 0;
	}
	h1,
	.meta {
		margin: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	h1 {
		font-size: var(--text-l);
	}
	.meta {
		max-width: none;
		font-size: var(--text-s);
		color: var(--fg-muted);
	}
	.controls {
		display: flex;
		align-items: center;
		gap: var(--space-2);
	}
	.count {
		font-weight: 600;
	}
	.stepper {
		display: flex;
		justify-content: space-between;
		gap: var(--space-2);
		margin: 0;
		padding: 0 0 var(--space-4);
		border-bottom: 1px solid var(--border);
		list-style: none;
	}
	.stepper li {
		flex: 1;
		display: grid;
		justify-items: center;
		gap: var(--space-1);
		font-size: var(--text-xs);
		text-align: center;
		color: var(--fg-muted);
	}
	.stepper li[aria-current] {
		font-weight: 600;
		color: var(--fg);
	}
	.dot {
		display: grid;
		place-items: center;
		width: 1.625rem;
		height: 1.625rem;
		border-radius: 50%;
		background: var(--bg-raised);
		font-weight: 600;
	}
	.past .dot {
		background: var(--accent-wash);
		color: var(--accent);
	}
	[aria-current] .dot {
		background: var(--accent);
		color: var(--on-accent);
	}
	.dot svg {
		width: 1rem;
		height: 1rem;
		fill: none;
		stroke: currentColor;
		stroke-width: 2.5;
		stroke-linecap: round;
		stroke-linejoin: round;
	}
	h2 {
		margin: 0;
		font-size: var(--text-l);
		line-height: 1.35;
		color: var(--fg);
	}
	.again {
		margin-bottom: var(--space-4);
	}
	h3 {
		margin: var(--space-6) 0 var(--space-2);
		font-size: var(--text-m);
	}
	.past {
		margin: 0;
		padding: 0;
		list-style: none;
		display: grid;
		gap: var(--space-1);
		font-size: var(--text-s);
	}
	.text {
		display: grid;
		gap: var(--space-3);
	}
	.text p {
		margin: 0;
	}
	.verdict {
		font-weight: 600;
	}
	.verdict.good {
		color: var(--accent);
	}
	.thought {
		font-family: ui-serif, Georgia, serif;
		font-size: var(--text-m);
	}
	.buttons {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-2) var(--space-4);
	}
	.links {
		font-size: var(--text-s);
	}
	.key {
		font-size: var(--text-xs);
		opacity: 0.65;
		margin-right: var(--space-1);
	}
	.tips {
		margin: 0;
		padding-left: var(--space-4);
		font-size: var(--text-s);
		color: var(--fg-muted);
	}
	.tips strong {
		color: var(--fg);
	}
	.moments {
		margin: 0;
		padding: 0;
		list-style: none;
		display: grid;
		gap: var(--space-3);
		font-size: var(--text-s);
	}
	.moments li {
		padding-left: var(--space-2);
		border-left: 2px solid transparent;
	}
	.moments li.here {
		border-left-color: var(--accent);
	}
	.moments button {
		margin-right: var(--space-2);
	}
	.moments .class.mistake {
		color: var(--accent);
	}
	.moments .class.blunder {
		color: var(--danger);
	}
	.moments .class.inaccuracy {
		color: var(--yellow);
	}
	.moments .steps {
		color: var(--fg-muted);
	}
	.moments .lesson {
		font-weight: 600;
	}
	.causes {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(8rem, 1fr));
		gap: var(--space-2);
	}
	.causes button {
		text-align: left;
	}
	.causes button.chosen {
		border-color: var(--accent);
		background: var(--accent-wash);
		color: var(--fg);
	}
	.lesson,
	.note {
		display: grid;
		gap: var(--space-1);
		font-size: var(--text-s);
	}
	.hunt {
		display: flex;
		align-items: center;
		gap: var(--space-2);
	}
	/* A small, quiet circled ? that brightens on hover or while open. */
	.help {
		display: grid;
		place-items: center;
		width: 1rem;
		height: 1rem;
		padding: 0;
		border: 1px solid var(--fg-faint);
		border-radius: 50%;
		background: none;
		font-size: var(--text-xs);
		line-height: 1;
		color: var(--fg-faint);
	}
	.help:hover:not(:disabled),
	.help[aria-expanded='true'] {
		background: none;
		border-color: var(--fg-muted);
		color: var(--fg-muted);
	}
	.flag.flagged {
		border-color: var(--accent);
		background: var(--accent-wash);
		color: var(--fg);
	}
	.note textarea {
		width: 100%;
		resize: vertical;
	}
	.noted {
		margin: var(--space-4) 0 0;
		padding: 0;
		list-style: none;
		display: grid;
		gap: var(--space-2);
		font-size: var(--text-s);
	}
	.noted button {
		margin-right: var(--space-2);
	}
</style>
